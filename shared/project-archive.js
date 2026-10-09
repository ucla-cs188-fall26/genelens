import { inputHash, analysisCurrency } from './analysis-run.js';
import {applicationLineage} from './application-lineage.js';
import { replacementDifference } from './sequence-proposal.js';

// JSON normalization makes hashes identical before and after download/import.
const snapshot = value => JSON.parse(JSON.stringify(value));
function freeze(value) { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; }

function externalReferences(value, path = '', found = []) {
  if (!value || typeof value !== 'object') return found;
  for (const [key, child] of Object.entries(value)) {
    const location = `${path}/${key.replaceAll('~','~0').replaceAll('/','~1')}`;
    if (typeof child === 'string' && /^https?:\/\//i.test(child)) found.push({ location, identity: child, resolver: child, availability: 'not-checked', content: 'not-bundled' });
    else if (typeof child === 'string' && /^(accession|remoteId|jobId|providerJobId)$/i.test(key)) found.push({ location, identity: child, provider: value.provider || value.source || 'see containing record', resolver: value.url || value.statusUrl || value.resultUrl || null, availability: 'not-checked', content: 'not-bundled', note: 'An identifier without a resolver requires its original provider; availability is not inferred.' });
    else if (child && typeof child === 'object') externalReferences(child, location, found);
  }
  return found;
}

/** No network, solver, or scientific request is performed while preparing an archive. */
export async function createProjectArchive(workspace, { evidence = null, automatic = null, viewedState = null, historyIndex = null, draft = null } = {}) {
  // Capture everything synchronously before hashing: edits during export belong to the next archive.
  const captured = snapshot({ workspace, evidence, automatic, viewedState, historyIndex, draft });
  const work = captured.workspace, state = work.state;
  // Keep prior provenance once, not duplicated inside both document snapshots on every round-trip.
  const inheritedArchive = work.archivedSnapshots || null;
  delete work.archivedSnapshots;
  const runs = [...(state.analyses || []), ...(state.researchRuns || []), ...(state.designs || [])];
  const sources = [...(state.tracks || []), ...(captured.evidence?.tracks || [])].map(track => ({
    id: track.id ?? null, source: track.source ?? null, version: track.sourceVersion ?? track.compatibility?.sourceVersion ?? 'not supplied',
    assembly: track.assembly ?? captured.evidence?.genome ?? state.genome,
    interval: track.scope ?? { start: captured.evidence?.start ?? state.start, end: captured.evidence?.end ?? state.end },
    status: track.status ?? 'unknown', completeness: track.completeness ?? null, truncated: track.truncated ?? null,
    resolver: track.url || track.sourceUrl || (/ucsc/i.test(String(track.source || track.compatibility?.adapter || '')) ? `https://genome.ucsc.edu/cgi-bin/hgTracks?db=${encodeURIComponent(track.assembly || state.genome)}&${encodeURIComponent(track.id)}=full` : null),
    availability: 'recorded-snapshot-only',
  }));
  const sections = {
    application: applicationLineage(),
    document: work,
    sequences: { working: state.sequence, reference: state.reference ?? null, source: state.source ?? null, sourceManifest: state.sourceManifest ?? null, revision: state.sequenceRevision ?? null, unknownBaseCount: (state.sequence.match(/[^ACGT]/gi) || []).length },
    annotations: { intervals: state.annotations || [], freeform: state.freeformAnnotations || [], deleted: state.deletedAnnotations || [], library: state.annotationLibrary || [] },
    differences: { representation: 'single-exact-replacement-envelope-not-variant-inference', referenceToWorking: replacementDifference(state.reference, state.sequence), edits: (work.events || []).filter(event => ['edit','batch','load','restore'].includes(event.type)) },
    evidence: { storedTracks: state.tracks || [], trackIntent: state.trackIntents || [], displayedSnapshot: captured.evidence, automaticSnapshot: captured.automatic, coverageRule: 'Statuses, missing intervals, unknown bases, truncation and numeric zero are preserved verbatim. Missing status means unknown, never evaluated absence.' },
    sources: { sequence: state.sourceManifest ?? { identity: state.source ?? null, version: state.sourceVersion ?? 'not supplied', assembly: state.genome, contig: state.chrom }, tracks: sources },
    results: { recorded: runs, computations: work.computationRuns || [], providerJobs:{alphafoldJobs:work.alphafoldJobs||[],proteinSearchJobs:work.proteinSearchJobs||[]}, models: state.models || [], structures:work.structureEvidence||[], structureEvidenceFetch:work.structureEvidenceFetch||{status:Array.isArray(work.structureEvidence)?'recorded-snapshot':'unknown',note:'No current availability check; absence of a snapshot is not evidence of no structures.'}, inheritedArchive },
    applicability: { workspaceId: work.id, revision: work.revision, capturedAt: new Date().toISOString(), runs: runs.map(record => ({ id: record.manifest?.id || record.id, status: record.manifest ? analysisCurrency(record.manifest, state) : 'unknown', reason: record.manifest ? 'Compared immutable run source with archived working construct; no execution or biological validation.' : 'Legacy result has no complete immutable manifest.' })), displayedContext: { state: captured.viewedState, historyIndex: captured.historyIndex }, unsavedDraft: captured.draft, draftApplied: false },
  };
  sections.externalArtifacts = { references: externalReferences(sections), availabilityChecked: false, note: 'Only JSON snapshots are bundled. Remote structures, provider files, model weights and uncached source tiles are not downloaded. Recorded job status is historical, not a current availability guarantee.' };
  sections.externalArtifacts.structureSnapshots=(work.structureEvidence||[]).map(record=>({id:record.id,content:record.content,coordinateMapHash:record.coordinateMapHash,rawFileContent:'not-bundled',rawFileSha256:record.provenance?.sha256,resolver:record.resolver,availability:record.availability,omissionReason:record.omissionReason??null}));
  const checksums = Object.fromEntries(await Promise.all(Object.entries(sections).map(async ([key,value]) => [key, await inputHash(value)])));
  const archive = { schema: 'biolens-coherent-archive/1', replay: { mode: 'stored-snapshots-and-ordered-events', executeScientificRequests: false, restoreActivePolicies: false }, sections, checksums };
  const bundle = { format: 'biolens-project', version: 3, exportedAt: sections.applicability.capturedAt, snapshotsIncluded: true, workspace: work, archive };
  bundle.integrity = { algorithm: 'SHA-256', digest: await inputHash(bundle), note: 'Integrity only; not an authenticated signature.' };
  return freeze(bundle);
}

export async function verifyProjectArchive(bundle) {
  if (!bundle.archive) return true; // Legacy projects remain supported.
  if (bundle.archive.schema !== 'biolens-coherent-archive/1' || bundle.integrity?.algorithm !== 'SHA-256') throw new Error('Unsupported archive integrity format.');
  const { integrity, ...body } = bundle;
  if (await inputHash(body) !== integrity.digest) throw new Error('Archive checksum mismatch: the file was changed or is incomplete.');
  for (const [key,value] of Object.entries(bundle.archive.sections)) if (await inputHash(value) !== bundle.archive.checksums[key]) throw new Error(`Archive section checksum mismatch: ${key}.`);
  if (await inputHash(bundle.workspace) !== await inputHash(bundle.archive.sections.document)) throw new Error('Archive document snapshots disagree.');
  return true;
}
