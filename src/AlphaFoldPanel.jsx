import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, download } from "./api.js";
import { buildAlphaFold3, safeStructureUrl } from "../shared/alphafold.js";
import { useWorkspaceJobs, workspaceJobs } from './use-workspace-jobs.js';
import JobMonitoringControls from './JobMonitoringControls.jsx';
import { useWorkspaceField } from './use-workspace-field.js';
import ComputationPolicyControls from './ComputationPolicyControls.jsx';
import { useSubmissionIdentity } from './use-submission-identity.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import { prepareAnnotatedProtein, structureResidueMapping } from '../shared/protein-context.js';
import {historicalProviderJobs,historicalStructureEvidence,validReplayCutoff} from '../shared/provider-replay.js';
import {structureCorrespondenceExport} from '../shared/structure-correspondence-export.js';
import {useToolMutationPermission} from './use-tool-mutation-permission.js';
import {useScopedFileImport} from './use-scoped-file-import.js';
import {captureStructureQuery,historicalStructureCorrespondences,selectHistoricalStructure} from '../shared/structure-observation.js';
import {archiveSupplement} from '../shared/archive-format.js';

export default function AlphaFoldPanel({ work, readOnly, mutationsAllowed=true, onError, onCreate, proteinContext = null, structureEnabled = false, replaySnapshot = null }) {
  const mutationBlocked=readOnly||!mutationsAllowed;
  const capturePermission=useToolMutationPermission(work.id,!mutationBlocked);
  if(readOnly)proteinContext=null; // Never reinterpret old evidence with a live transcript result.
  const preparedProtein=prepareAnnotatedProtein(proteinContext);
  const replayKey=readOnly?replaySnapshot?.key||'unavailable':'live';
  const field = (key, value) => useWorkspaceField(work.id, 'alphafold'+(readOnly?`:replay:${replayKey}`:''), key, value);
  const [accession, setAccession] = field('accession', ""), [records, setRecords] = field('records', null),
    [config, setConfig] = useState(null),
    [name, setName] = field('name', work.state.name), [type, setType] = field('type', "dna"),
    [sequence, setSequence] = field('sequence', work.state.sequence), [partners, setPartners] = field('partners', "[]"),
    [seed, setSeed] = field('seed', 1), [consent, setConsent] = useState(false), [busy, setBusy] = field('busy', false),
    [protein, setProtein] = field('protein', ""), [email, setEmail] = field('email', ""), [searchConsent, setSearchConsent] = useState(false);
  const [sequenceLinked, setSequenceLinked] = field('sequenceLinked', true);
  const importSequence=useScopedFileImport({scope:JSON.stringify([work.id,replayKey]),readOnly,isOwnerCurrent:()=>true,maxBytes:250000,parse:raw=>raw,onImport:raw=>{setSequenceLinked(false);setSequence(raw);},onError});
  const [accessionLinked,setAccessionLinked]=field('accessionLinked',true);
  const [selectedAlignment,setSelectedAlignment]=field('selectedAlignment',null);
  const [structureEvidence,setStructureEvidence]=field('structureEvidence',[]);
  const [structureCorrespondences,setStructureCorrespondences]=field('structureCorrespondences',work.structureCorrespondences||[]);
  useEffect(()=>{if(!readOnly)setStructureCorrespondences(work.structureCorrespondences||[]);},[work.id,readOnly]);
  const lookupOwner=`${work.id}:${replayKey}`,lookupRequests=useRef({owner:lookupOwner,generation:0});
  if(lookupRequests.current.owner!==lookupOwner)lookupRequests.current={owner:lookupOwner,generation:0};
  useEffect(()=>()=>{lookupRequests.current.generation++;},[]);
  function beginLookup(){const owner=lookupRequests.current,generation=++owner.generation;return()=>lookupRequests.current===owner&&owner.generation===generation;}
  const committedLinkedAccession=useRef(null);
  useLayoutEffect(()=>{
    if(readOnly||!accessionLinked)return;
    // Retire the previous derived lookup at commit, before a late response can
    // publish during the gap preceding passive effect cleanup.
    const missing=proteinContext?.verifiedAccession!==true||!proteinContext.accession;
    const identity=JSON.stringify([lookupOwner,missing?null:proteinContext.accession]),changed=committedLinkedAccession.current!==null&&committedLinkedAccession.current!==identity;
    committedLinkedAccession.current=identity;
    if(missing||changed||lookupRequests.current.generation)lookupRequests.current.generation++;
    if(missing)setAccession('');
    if(missing||changed){setRecords(null);setSelectedAlignment(null);}
  },[lookupOwner,readOnly,accessionLinked,proteinContext?.verifiedAccession,proteinContext?.accession]);
  useEffect(()=>{if(!lookupRequests.current.generation&&!records?.length&&structureEvidence.length)setRecords([...new Map(structureEvidence.filter(item=>item.record?.entryId&&(!accession||[item.record.uniprotAccession,item.record.accession].includes(accession))).map(item=>[item.record.entryId,item.record])).values()]);},[structureEvidence]);
  useEffect(()=>{if(readOnly)return;let active=true;setStructureEvidence(work.structureEvidence||[]);api(`/workspaces/${work.id}/structure-evidence`).then(result=>{if(active&&Array.isArray(result))setStructureEvidence(result);}).catch(error=>{if(active)onError(error.message);});return()=>{active=false;};},[work.id,readOnly]);
  const [authorization,setAuthorization]=useState({trigger:'user'});
  const [searchAuthorization,setSearchAuthorization]=useState({trigger:'user'});
  const afSubmission=useSubmissionIdentity(work.id,'alphafold3'), searchSubmission=useSubmissionIdentity(work.id,'protein-similarity');
  const monitored = useWorkspaceJobs(work.id);
  const archived=work.archivedSnapshots?.sections?.results;
  const evidence=React.useMemo(()=>readOnly?historicalStructureEvidence([...(work.structureEvidence||[]),...(archiveSupplement(work.archivedSnapshots,'structureEvidence')||[])],replaySnapshot):structureEvidence,[readOnly,work.structureEvidence,work.archivedSnapshots,structureEvidence,replaySnapshot?.revision,replaySnapshot?.at]);
  const correspondences=React.useMemo(()=>readOnly?historicalStructureCorrespondences([...(work.structureCorrespondences||[]),...(archiveSupplement(work.archivedSnapshots,'structureCorrespondences')||[])],replaySnapshot):structureCorrespondences,[readOnly,work.structureCorrespondences,work.archivedSnapshots,structureCorrespondences,replaySnapshot?.revision,replaySnapshot?.at]);
  const displayedRecords=readOnly?[...new Map([...correspondences.map(item=>[item.entryId,{entryId:item.entryId}]),...evidence.filter(item=>item.record?.entryId).map(item=>[item.record.entryId,item.record])]).values()]:records;
  const jobs = readOnly?historicalProviderJobs([...(work.alphafoldJobs||[]),...(archiveSupplement(work.archivedSnapshots,'alphafoldJobs')||[]),...monitored.jobs],replaySnapshot):monitored.jobs;
  const searchJobs = readOnly?historicalProviderJobs([...(work.proteinSearchJobs||[]),...(archiveSupplement(work.archivedSnapshots,'proteinSearchJobs')||[]),...monitored.similarity],replaySnapshot):monitored.similarity;
  const [cancellingJob,setCancellingJob]=field('cancellingJob',null),[cancelMessage,setCancelMessage]=field('cancelMessage','');
  async function cancelJob(job){if(mutationBlocked||!capturePermission()()||cancellingJob)return;setCancellingJob(job.id);try{const result=await api(`/workspaces/${work.id}/alphafold/jobs/${job.id}/cancel`,{});setCancelMessage(`Cancellation ${result.cancellation?.status||result.status}. Provider state: ${result.status}. Stopping refresh is a separate action.`);await workspaceJobs.refresh(work.id);}catch(error){onError(error.message);}finally{setCancellingJob(null);}}
  useEffect(() => {
    if (!sequenceLinked) return;
    if (sequenceLinked === 'dna' || !proteinContext) { setType('dna'); setSequence(work.state.sequence); }
    else if (preparedProtein.status === 'ready') { setType('protein'); setSequence(preparedProtein.sequence); }
    else { setType('protein'); setSequence(''); }
  }, [sequenceLinked, type, work.state.sequence, proteinContext?.protein, proteinContext?.status,preparedProtein.sequence,preparedProtein.status]);
  const base = `/workspaces/${work.id}/alphafold`;
  useEffect(() => {
    if(readOnly)return;
    let alive = true;
    api("/alphafold/config")
      .then(c => { if (alive) setConfig(c); }).catch(e => {if(alive)onError(e.message);});
    if (!readOnly) workspaceJobs.ensure(work.id);
    return () => { alive = false; };
  }, [work.id, readOnly]);
  async function run(task,{allowReplay=false,mutation=false}={}) {
    if (busy || readOnly&&!allowReplay || mutation&&(mutationBlocked||!capturePermission()())) return;
    const owner=lookupRequests.current;
    setBusy(true);
    try { await task(); } catch (e) { if(lookupRequests.current===owner)onError(e.message); } finally { setBusy(false); }
  }
  function input() { return { name, type, sequence, seed: Number(seed), partners: JSON.parse(partners) }; }
  async function lookup(id = accession,alignment=null) {
    if(readOnly)return;
    const isCurrent=beginLookup();setSelectedAlignment(alignment);setAccessionLinked(false);setRecords(null);setAccession(id);
    try{const result=await api("/alphafold/database/"+encodeURIComponent(id.trim()));if(isCurrent())setRecords(result);}
    catch(error){if(isCurrent())throw error;}
  }
  useEffect(() => {
    if (readOnly || !accessionLinked || proteinContext?.verifiedAccession !== true || !proteinContext.accession) return;
    setAccession(proteinContext.accession);
    if (!structureEnabled || readOnly) return;
    let cancelled=false;const isCurrent=beginLookup();setRecords(null);setSelectedAlignment(null);
    api('/alphafold/database/'+encodeURIComponent(proteinContext.accession)).then(result=>{if(!cancelled&&isCurrent())setRecords(result);}).catch(error=>{if(!cancelled&&isCurrent())onError(error.message);});
    return()=>{cancelled=true;};
  }, [work.id,proteinContext?.accession, proteinContext?.verifiedAccession, accessionLinked, structureEnabled, readOnly]);
  return <section className="optimization alphafold-panel">
    {!readOnly&&!mutationsAllowed&&<p role="status" aria-label="Live project permissions">Read-only shared project: use an editable copy to run or save analyses. Inspection and exports remain available.</p>}
    {!readOnly&&<JobMonitoringControls workspaceId={work.id} />}
    <ToolDraftStatus workspaceId={work.id} />
    <div className="section-title"><div><span className="eyebrow">STRUCTURE LOOKUP & PREDICTION</span><h2>AlphaFold</h2>
      <p>Existing database proteins, similarity search, and new AlphaFold3 jobs are separate workflows. Structure predictions do not verify biological function.</p></div></div>
    {readOnly && <p role="status">Historical observations only. Live lookup, submission, policy activation and status polling are disabled. {validReplayCutoff(replaySnapshot)?`Cutoff: revision ${replaySnapshot.revision}, ${new Date(replaySnapshot.at).toISOString()}.`:'Historical cutoff unavailable.'} Equal-millisecond observations are excluded because event ordering is unavailable. {!jobs.length&&!searchJobs.length&&'No eligible stored provider snapshot; legacy or pruned history is unavailable, not reconstructed from current jobs.'} {!evidence.length&&'No structure evidence recorded before this cutoff.'}</p>}
    {!readOnly&&monitored.error && <p role="status">Job monitoring {monitored.status}: {monitored.error} <button onClick={() => workspaceJobs.refresh(work.id)}>Resume status refresh</button></p>}
    <div className="studio-grid"><div className="studio-input">
      <h3>Existing protein structures</h3>
      <label className="field-label" htmlFor="af-accession">UniProt accession</label>
      <input id="af-accession" value={accession} onChange={e => {setAccessionLinked(false);setAccession(e.target.value);}} />
      {proteinContext && <p role="status">Annotated protein context: {proteinContext.status}. {proteinContext.verifiedAccession !== true && 'No verified protein accession; a transcript or gene name is not enough for accession lookup.'}</p>}
      {proteinContext&&<p role="status">{preparedProtein.reason}</p>}
      {proteinContext?.verifiedAccession&&<p>Accession {proteinContext.accession} · {proteinContext.accessionProvenance?.source} · {proteinContext.accessionProvenance?.verification}. Context: {proteinContext.origin?.genome}/{proteinContext.origin?.chrom}, transcript {proteinContext.origin?.transcriptId}.</p>}
      <button disabled={busy||readOnly} onClick={() => run(() => lookup())}>Look up AlphaFold database</button>
      <p>Lookup fetches existing protein predictions—not predictions of your edited DNA. Results may have multiple fragments.</p>
      {displayedRecords && (displayedRecords.length ? displayedRecords.map((record, i) => <article key={(record.entryId || record.modelEntityId || i) + "-" + i}>
        <h4>{record.uniprotDescription || record.entryId || record.modelEntityId || accession}</h4>
        <p>{record.organismScientificName} · residues {record.uniprotStart ?? "?"}–{record.uniprotEnd ?? "?"} · version {record.latestVersion ?? "?"}</p>
        <p>{record.toolUsed || "Prediction method not supplied"} · {record.entryId || record.modelEntityId} · reported global confidence {record.globalMetricValue ?? "not supplied"}</p>
{readOnly?<HistoricalStructure {...selectHistoricalStructure(record.entryId,evidence,correspondences)}/>:<StructureMapping record={record} context={proteinContext} alignment={selectedAlignment} readOnly={readOnly} mutationsAllowed={mutationsAllowed} onError={onError} work={work} workspaceId={work.id} savedEvidence={evidence.filter(item=>item.record?.entryId===record.entryId).at(-1)} onCorrespondence={item=>setStructureCorrespondences(previous=>[...previous.filter(record=>record.id!==item.id),item])} onEvidence={item=>setStructureEvidence(previous=>[...previous.filter(record=>record.id!==item.id),item])}/>}
        {[['mmCIF', record.cifUrl], ['PDB', record.pdbUrl], ['Confidence JSON', record.paeDocUrl]].map(([label, url]) => safeStructureUrl(url) && <a key={label} href={safeStructureUrl(url)} target="_blank" rel="noreferrer">{label} ↗ </a>)}
        {record.uniprotSequence && <button onClick={() => { setProtein(record.uniprotSequence); }}>Use protein for similarity search</button>}
      </article>) : <p>{readOnly?'No eligible historical structure observation.':'No database prediction found for this accession.'}</p>)}
      {!readOnly&&<SavedStructureEvidence evidence={evidence} correspondences={correspondences}/>}
      <h3>Protein similarity search</h3>
      <p>BLASTP against UniProtKB/Swiss-Prot. A similar protein is not necessarily an identical structure or function, and may not have an AlphaFold entry.</p>
      <label className="field-label" htmlFor="af-protein">Protein sequence / single-record FASTA</label>
      <textarea id="af-protein" className="json-editor" value={protein} onChange={e => setProtein(e.target.value)} />
      <label className="field-label" htmlFor="af-email">Email required by EMBL-EBI</label>
      <input id="af-email" type="email" value={email} onChange={e => setEmail(e.target.value)} />
      <label><input type="checkbox" checked={searchConsent} onChange={e => setSearchConsent(e.target.checked)} /> Send this protein sequence and email to EMBL-EBI for BLAST.</label>
      {!readOnly&&<ComputationPolicyControls workspaceId={work.id} action="protein-similarity" provider="embl-ebi-blastp" input={{sequence:protein,email}} mutationsAllowed={mutationsAllowed} consentGranted={searchConsent} onAuthorization={setSearchAuthorization} onError={onError}/>}
      <button disabled={busy || mutationBlocked || (!searchConsent && !searchAuthorization.policyId)} onClick={() => run(async () => {
        const payload={sequence:protein,email};
        try { await api(base + "/similarity", {...payload,consent:searchConsent||Boolean(searchAuthorization.policyId),computation:searchSubmission.begin(payload,searchAuthorization)}); searchSubmission.acknowledged(); }
        catch(error){searchSubmission.rejected(error);throw error;}
        finally { await workspaceJobs.refresh(work.id); }
      },{mutation:true})}>Find similar proteins</button>
      {searchJobs.map(job => <article key={job.id}><strong>BLAST: {job.status}</strong>
        {typeof job.sequence==='string'&&<button onClick={()=>download('blast-'+job.id+'-query.json',JSON.stringify({jobId:job.id,sequence:job.sequence,database:job.database,provider:job.provider,inputHash:job.inputHash,historicalObservation:job.historicalObservation,limitations:'Stored query only. Contact email and unspecified request fields are not reconstructed.'},null,2))}>Export stored search query</button>}
        {readOnly&&<HistoricalJobNotice job={job}/>}
        {job.error && <p>{job.error}</p>}
        {job.noHits && <p>No significant hits reported by BLAST.</p>}
        {job.parsingWarning && <p>{job.parsingWarning}</p>}
        {(job.hits || []).map((hit, i) => <div key={hit.accession || i}>
          <button disabled={busy||readOnly} onClick={() => run(() => lookup(hit.accession))}>Look up {hit.accession} in AlphaFold DB</button>
          {(hit.alignments||[]).map(hsp=><button key={hsp.id} disabled={busy||readOnly||hsp.status!=='parsed'} onClick={()=>run(()=>lookup(hit.accession,{jobId:job.id,querySequence:job.sequence,accession:hit.accession,hsp}))}>Map explicit alignment {hsp.id+1} to {hit.accession}{hsp.status!=='parsed'?' · incomplete':''}</button>)}
          {hit.alignmentsTruncated&&<small>First 100 HSPs retained for this hit; additional alignments are not mapped.</small>}
          <p>{hit.identityPercent != null ? `${hit.identityPercent}% identity` : "Identity unavailable"} · alignment {hit.alignmentLength ?? "?"} aa · E-value {hit.evalue ?? "?"}. First alignment segment, not whole-query identity.</p>
        </div>)}
        {job.result && <button onClick={() => download("blast-" + job.id + ".txt", job.result, "text/plain")}>Download BLAST report</button>}
        {job.resultTruncated && <p>Stored report truncated to 100,000 characters.</p>}
      </article>)}
    </div><div className="studio-output">
      <h3>New AlphaFold3 input</h3>
      <label className="field-label" htmlFor="af-name">Job name</label><input id="af-name" value={name} onChange={e => setName(e.target.value)} />
      <label className="field-label" htmlFor="af-type">Main chain type</label>
      <select id="af-type" value={type} onChange={e => {importSequence.invalidate();setSequenceLinked(false);setType(e.target.value);}}><option value="dna">DNA</option><option value="protein">Protein</option><option value="rna">RNA</option></select>
      <label className="field-label" htmlFor="af-sequence">Sequence / single-record FASTA</label>
      <textarea id="af-sequence" className="json-editor" value={sequence} onChange={e => { importSequence.invalidate();setSequenceLinked(false); setSequence(e.target.value); }} />
      <p role="status">Sequence: {sequenceLinked ? (type === 'dna' ? 'linked to current working DNA' : sequence ? 'linked to annotated translated protein; not an inferred reference structure identity' : 'annotated protein unavailable or incomplete; choose a valid interpretation') : 'user-supplied; retained when browsing or editing'}.</p>
      <div className="button-row"><button onClick={() => { importSequence.invalidate();setType("dna"); setSequenceLinked('dna'); setSequence(work.state.sequence); }}>Use current edited DNA</button>
        <label>Upload FASTA / text <input type="file" disabled={readOnly} accept=".fa,.fasta,.fna,.faa,.txt" onChange={importSequence} /></label></div>
      <label className="field-label" htmlFor="af-partners">Partner chains (JSON array: type, sequence, optional id)</label>
      <textarea id="af-partners" value={partners} onChange={e => setPartners(e.target.value)} placeholder={'[{"type":"protein","id":"B","sequence":"MPEPTIDE"}]'} />
      <label className="field-label" htmlFor="af-seed">Random seed</label><input id="af-seed" type="number" min="0" max="2147483647" value={seed} onChange={e => setSeed(e.target.value)} />
      <button disabled={busy} onClick={() => run(() => { const data = buildAlphaFold3(input()); download("alphafold3-input.json", JSON.stringify(data, null, 2)); },{allowReplay:true})}>Export AlphaFold3 JSON</button>
      <button disabled={busy || readOnly || type !== "dna"} onClick={() => run(() => { const data = buildAlphaFold3(input()); onCreate(data.sequences[0].dna.sequence, name); })}>Open DNA in sequence editor</button>
      <p>Exports native alphafold3 dialect v1 (not the AlphaFold Server website format). DNA allows only A/C/G/T; ambiguous bases are rejected. No automatic translation or double-strand partner is assumed. Large inputs may exceed GPU capacity.</p>
      <h3>Connected AF3 backend</h3>
      <p>{readOnly?'Backend configuration is not retrieved in historical replay.':config?.configured ? "Configured server-side job adapter. Submission sends this input to that backend." : "Not connected. Configure BIOLENS_AF3_URL and optional BIOLENS_AF3_TOKEN on the BioLens server; export works without a backend."}</p>
      <label><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> I agree to send these sequences to the configured AF3 backend and accept its compute costs.</label>
      {!readOnly&&<ComputationPolicyControls workspaceId={work.id} action="alphafold3" provider="configured-af3" input={{input:{name,type,sequence,seed:Number(seed),partners:(()=>{try{return JSON.parse(partners);}catch{return null;}})()},providerIdentity:config?.providerIdentity??null}} mutationsAllowed={mutationsAllowed} consentGranted={consent} onAuthorization={setAuthorization} onError={onError} />}
      <button disabled={busy || mutationBlocked || !config?.configured || (!consent && !authorization.policyId)} onClick={() => run(async () => {
        const data = input(); buildAlphaFold3(data);
        try { await api(base + "/jobs", { input: data, consent:consent||Boolean(authorization.policyId), computation:afSubmission.begin(data,authorization) }); afSubmission.acknowledged(); setConsent(false); }
        catch(error){afSubmission.rejected(error);throw error;}
        finally { await workspaceJobs.refresh(work.id); }
      },{mutation:true})}>Submit AlphaFold3 job</button>
      <p>Protein-search cancellation is not supported by this BLAST adapter. Stop refreshing only pauses local status checks; it does not stop EMBL-EBI computation.</p>
      {!readOnly&&!config?.cancellationSupported&&<p>The configured AlphaFold3 adapter has not declared cancellation support. Manage running jobs at the original provider.</p>}
      {cancelMessage&&<p role="status">{cancelMessage}</p>}
      {jobs.map(job => <article key={job.id}><strong>{job.input?.name || "AF3 job"}: {job.status}</strong>
        {job.input&&<button onClick={()=>download('af3-'+job.id+'-input.json',JSON.stringify({jobId:job.id,input:job.input,inputHash:job.inputHash,historicalObservation:job.historicalObservation},null,2))}>Export stored job input</button>}
        {readOnly&&<HistoricalJobNotice job={job}/>}
        {!['completed','failed','cancelled'].includes(job.status)&&<button disabled={mutationBlocked||!!cancellingJob||!config?.cancellationSupported||['requested','unknown'].includes(job.cancellation?.status)} onClick={()=>cancelJob(job)}>Request cancellation of {job.input?.name||job.id}</button>}
        {job.cancellation&&<p>Cancellation {job.cancellation.status}; confirmed cancellation is separate from a request. {job.cancellation.error}</p>}
        {job.error && <p>{job.error}</p>}
        {job.results != null && <><pre className="sequence-result">{JSON.stringify(job.results, null, 2)}</pre><button onClick={() => download("af3-results-" + job.id + ".json", JSON.stringify(job.results, null, 2))}>Download job results</button></>}
      </article>)}
    </div></div>
  </section>;
}
function HistoricalJobNotice({job}){return <p role="status">Stored observation at {new Date(job.historicalObservation.observedAt).toISOString()}, workspace revision {job.historicalObservation.workspaceRevision}. This is the last recorded observation before the cutoff, not an inferred provider transition. {job.historicalObservation.omittedSnapshots>0&&`${job.historicalObservation.omittedSnapshots} intermediate snapshots omitted by retention bounds.`} {job.inputUnavailable} {job.outputUnavailable?.reason} {job.observationUnavailable?.reason} {job.pollError}</p>;}
export function SavedStructureEvidence({evidence,correspondences}){
  const [limit,setLimit]=useState(20);
  const entryIds=[...new Set([...evidence.map(item=>item.record?.entryId),...correspondences.map(item=>item.entryId)].filter(id=>typeof id==='string'&&id.length))];
  if(!entryIds.length)return null;
  return <details aria-label="Saved structure evidence"><summary>Saved structure evidence ({entryIds.length})</summary><p>Recorded snapshots, not the current protein context. Stored correspondence is shown as recorded; opening this view does not look up a protein or reinterpret its residues.</p>{entryIds.slice(0,limit).map(entryId=><article key={entryId}><h4>{entryId}</h4><HistoricalStructure {...selectHistoricalStructure(entryId,evidence,correspondences)}/></article>)}{entryIds.length>limit&&<button onClick={()=>setLimit(value=>value+20)}>Show 20 more saved structures ({entryIds.length-limit} remaining)</button>}</details>;
}
function HistoricalStructure({evidence,correspondence}){return <div><p>Stored structure evidence recorded {evidence.recordedAt}, original revision {evidence.origin?.revision}. {evidence.content}. {correspondence?'Stored residue correspondence is shown verbatim, not recomputed against current DNA.':'Stored residue correspondence is unavailable; it is not recomputed in this recorded view.'} {evidence.omissionReason}</p>{correspondence&&<section aria-label="Stored structure correspondence"><p>Original query revision {correspondence.queryOrigin.revision}; applicability {correspondence.mapping.status}. {correspondence.mapping.reason}</p><p>{correspondence.validationScope?.transcript} {correspondence.validationScope?.referenceFlanks}</p><p>{correspondence.mapping.mapped.length} mapped residues; unavailable ranges: {correspondence.mapping.unavailable.map(range=>`${range.start}–${range.end}: ${range.reason}`).join('; ')||'none reported'}.</p><button onClick={()=>download(`${evidence.record.entryId}-historical-correspondence.json`,JSON.stringify(correspondence,null,2),'application/json')}>Export stored structure correspondence</button></section>}<button onClick={()=>download(`${evidence.record.entryId}-historical-evidence.json`,JSON.stringify(evidence,null,2),'application/json')}>Export stored structure evidence</button></div>;}

function StructureMapping({record,context,alignment,readOnly,mutationsAllowed=true,onError,work,workspaceId,savedEvidence,onEvidence,onCorrespondence}) {
  const [coordinateMap,setCoordinateMap]=useState(null),[loading,setLoading]=useState(false),epoch=useRef(0);
  const [observationStatus,setObservationStatus]=useState('');
  const capturePermission=useToolMutationPermission(workspaceId,!readOnly&&mutationsAllowed);
  useEffect(()=>{epoch.current++;setCoordinateMap(null);setLoading(false);return()=>{epoch.current++;};},[workspaceId,record,readOnly]);
  async function retrieve(){
    if(readOnly||loading)return;const permission=capturePermission(),request=++epoch.current;let query=null;
    if(mutationsAllowed&&permission()){try{query=captureStructureQuery(work,context,alignment);}catch(error){setObservationStatus('Correspondence not recorded: '+error.message);}}
    setLoading(true);
    try{const accession=record.uniprotAccession||record.accession;
      const saveAllowed=mutationsAllowed&&permission(),result=saveAllowed?await api(`/workspaces/${workspaceId}/structure-evidence`,{accession,entryId:record.entryId}):await api('/alphafold/database/'+encodeURIComponent(accession)+'/structure?'+new URLSearchParams({entryId:record.entryId}));
      if(epoch.current===request){setCoordinateMap(result.coordinateMap);if(mutationsAllowed&&result.evidence)onEvidence(result.evidence);}
      if(query&&result.evidence&&permission()){
        const observation=await api(`/workspaces/${workspaceId}/structure-correspondences`,{query,evidenceId:result.evidence.id,coordinateMapHash:result.evidence.coordinateMapHash});
        if(epoch.current===request){onCorrespondence?.(observation);setObservationStatus('Original query correspondence recorded for replay. Transcript annotations and external reference flanks remain declared context, not independently verified biological evidence.');}
      }}
    catch(error){if(epoch.current===request)onError(error.message);}finally{if(epoch.current===request)setLoading(false);}
  }
  const availableMap=coordinateMap||savedEvidence?.coordinateMap||record.coordinateMap;
  const mapping=structureResidueMapping({...record,coordinateMap:availableMap},context,{alignment});
  return <div className="structure-residue-mapping"><p>Applicability: {mapping.status}. {mapping.reason}</p>
    {observationStatus&&<p role="status">{observationStatus}</p>}
    {!mutationsAllowed&&<small>Live read-only inspection: coordinates can be retrieved and exported, but no evidence is saved to this project.</small>}
    <button disabled={readOnly||loading||!record.entryId||!(record.uniprotAccession||record.accession)} onClick={retrieve}>{loading?'Retrieving coordinates…':'Check actual structure coordinates'}</button>
    <p>Coordinate availability: {mapping.coordinates.status}. {mapping.coordinates.reason}</p>
    {mapping.coordinates.chains.length>0&&<p>{mapping.coordinates.chains.map(chain=>`Chain ${chain.labelAsymId} (author ${(chain.authAsymIds||[]).join(', ')||'unknown'}): ${chain.status} · ${chain.basis}`).join('; ')}</p>}
    {savedEvidence&&<p>Recorded evidence: {savedEvidence.content}. Original workspace revision {savedEvidence.origin.revision}, sequence hash {savedEvidence.origin.sequenceHash}. {savedEvidence.omissionReason} Current correspondence is revalidated, not inferred from the saved revision.</p>}
    {availableMap&&<><button onClick={()=>download(`${record.entryId}-coordinates.json`,JSON.stringify(structureCorrespondenceExport({record,coordinateMap:availableMap,mapping,evidence:savedEvidence,context,workspaceId}),null,2),'application/json')}>Export coordinates and correspondence</button><p>SHA-256 {availableMap.provenance?.sha256} · retrieved {availableMap.provenance?.fetchedAt}. Predicted model coordinates, not measured conformation. Export retains models, alternate locations and occupancies.</p></>}
    {mapping.coordinates.status==='sequence-validated'&&<details><summary>Coordinate presence by query residue</summary><p>Missing coordinates remain distinct from unavailable sequence correspondence. All mapped positions are included in the export.</p><ul>{mapping.mapped.slice(0,100).map(residue=><li key={residue.index}>Query {residue.index}: {residue.coordinates?.status||'unresolved'} · {(residue.coordinates?.chains||[]).map(chain=>`chain ${chain.labelAsymId}, label ${chain.labelSeqId}, author ${chain.authSeqId??'?'}${chain.insertionCode||''}, ${chain.status}, models [${chain.models.map(model=>model??'unspecified').join(', ')}], altlocs [${chain.alternateLocations.map(alt=>alt??'default').join(', ')}]`).join('; ')}</li>)}</ul></details>}
    {mapping.coverage&&<><p>Reported target-protein fragment: residues {mapping.coverage.start}–{mapping.coverage.end} (one-based inclusive). {mapping.mapped.length} query residues have CDS base mappings. Metadata bounds do not verify chain coordinate availability or internal missing residues.</p>
      {mapping.provenance&&<p>Alignment job {mapping.provenance.jobId} · HSP {mapping.provenance.hspId+1} · {mapping.provenance.source} · {mapping.provenance.version}. Confidence scores do not establish applicability or function.</p>}
      {mapping.unavailable.length>0&&<p>Unavailable ranges: {mapping.unavailable.map(range=>`${range.start}–${range.end}: ${range.reason}`).join('; ')}.</p>}
      <details><summary>Residue-to-genome correspondence</summary><p>Base coordinates are zero-based. Inserted bases have no source coordinate; reference-derived flanks have no working coordinate.</p><ol>{mapping.mapped.slice(0,100).map(residue=><li key={residue.index}>Residue {residue.index} {residue.aminoAcid}{residue.targetIndex?' → target '+residue.targetIndex+' '+residue.targetAminoAcid+(residue.identical?' (identical)':' (mismatch)'):''} ({residue.codon}) · working [{residue.bases.map(base=>base.working??'reference').join(', ')}] · source [{residue.bases.map(base=>base.source??'inserted').join(', ')}]</li>)}</ol>{mapping.mapped.length>100&&<small>First 100 mappings shown; complete correspondence remains available in the prepared transcript.</small>}</details>
      {mapping.stopCodon&&<small>The terminal stop codon remains in CDS mapping and is not a protein residue.</small>}
    </>}
  </div>;
}
