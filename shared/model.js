import { IUPAC_COMPLEMENT, createAnchor, createReferenceAnchor, sequenceRevision, reviseSequence, mapAnnotation, projectReferenceInterval, sliceSegments } from './coordinate-model.js';
import { normalizeAnnotationProvenance } from './annotation-provenance.js';
import { browseLocation } from './browsing.js';
import { isImportedTrack } from './import-source-context.js';
import { inspectionSelectionContext } from './selection-source-context.js';
import {workingEvidenceSource} from './evidence-source-context.js';
import {restoredAnnotationTarget} from './annotation-restoration.js';
export { displayedEdit, createAnchor, projectReferenceInterval } from './coordinate-model.js';
export const BASE_COLORS = {
  A: "#66dfb1",
  T: "#f6b96b",
  G: "#ad9cfa",
  C: "#6bbdf7",
  N: "#87959f",
};
export const complement = (s) =>
  s
    .toUpperCase()
    .replace(
      /[ACGTRYSWKMBDHVN]/g,
      (b) => IUPAC_COMPLEMENT[b],
    );
export const reverseComplement = (s) => {
  // Uppercase first (including expansions), then reverse UTF-16 code units,
  // exactly as complement(s).split('').reverse().join('') did.
  const upper = s.toUpperCase(), result = new Array(upper.length);
  for (let i = 0; i < upper.length; i++) {
    const base = upper[upper.length - 1 - i];
    result[i] = IUPAC_COMPLEMENT[base] || base;
  }
  return result.join('');
};
function validPresentation(value = {}) {
  if (!value || typeof value !== 'object' || JSON.stringify(value).length > 4000) throw new Error('Invalid annotation presentation.');
  return structuredClone(value);
}
function annotationAnchor(state, target, kind, previous) {
  if (target.domain !== 'reference') {
    if (previous?.domain === 'reference') throw new Error('Reference highlight identity cannot be changed to a project target.');
    return createAnchor(state, target);
  }
  if (kind !== 'highlight') throw new Error('Only interval highlights may target an unloaded reference region.');
  const anchor = createReferenceAnchor(target);
  if (previous && (previous.domain !== anchor.domain || previous.assembly !== anchor.assembly || previous.contig !== anchor.contig)) throw new Error('Highlight coordinate identity cannot be changed.');
  return anchor;
}
function pinnedCardSnapshots(cards) {
  if (!Array.isArray(cards) || cards.length > 10) throw new Error('At most 10 pinned record cards may be saved.');
  const keys = new Set();
  const metadata = (value, depth = 0, budget = { nodes: 0 }) => {
    if (++budget.nodes > 2000 || depth > 8) throw new Error('Pinned record metadata exceeds the supported nesting budget.');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.length <= 8000) return value;
    if (Array.isArray(value) && value.length <= 200) return value.map(item => metadata(item, depth + 1, budget));
    if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value)) && Object.keys(value).length <= 100) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => {
        if (['__proto__', 'prototype', 'constructor'].includes(key) || key.length > 200) throw new Error('Invalid pinned record metadata key.');
        return [key, metadata(item, depth + 1, budget)];
      }));
    }
    throw new Error('Pinned record metadata must contain bounded JSON values.');
  };
  return cards.map(card => {
    if (!card || typeof card.key !== 'string' || !card.key || card.key.length > 200 || keys.has(card.key)) throw new Error('Pinned cards require distinct record keys.');
    keys.add(card.key);
    if (!['assembly', 'chrom'].every(key => typeof card[key] === 'string' && card[key].length > 0 && card[key].length <= 80)) throw new Error('Pinned cards require an assembly and chromosome.');
    if (!Array.isArray(card.position) || card.position.length !== 3 || !card.position.every(value => Number.isFinite(value) && Math.abs(value) < 1e8)) throw new Error('Pinned cards require a finite scene anchor.');
    if (!card.record || typeof card.record !== 'object' || Array.isArray(card.record)) throw new Error('Pinned cards require a record snapshot.');
    const record = metadata(card.record);
    if (JSON.stringify(record).length > 16384) throw new Error('Pinned record snapshots are limited to 16 KB each.');
    return { key: card.key, record, position: [...card.position], assembly: card.assembly, chrom: card.chrom };
  });
}
function validateSketch(p) {
  if (!Array.isArray(p.points) || p.points.length < 2 || p.points.length > 4096 || !p.points.every(point => Array.isArray(point) && point.length >= 2 && point.length <= 3 && point.every(Number.isFinite))) throw new Error('A locus sketch requires 2–4096 finite vector points.');
  if (!p.plane || !Array.isArray(p.plane.origin) || p.plane.origin.length !== 3 || !p.plane.origin.every(Number.isFinite) || !Array.isArray(p.plane.quaternion) || p.plane.quaternion.length !== 4 || !p.plane.quaternion.every(Number.isFinite)) throw new Error('A locus sketch requires an authoring plane.');
  if (JSON.stringify(p.style || {}).length > 2000) throw new Error('Sketch style is too large.');
}
export function dna(s, allowEmpty = false) {
  if (
    typeof s !== "string" ||
    (!allowEmpty && !s.length) ||
    /[^ACGTRYSWKMBDHVN]/i.test(s) ||
    s.length > 100000
  )
    throw new Error("Use IUPAC DNA symbols A C G T R Y S W K M B D H V N; maximum 100,000 bases.");
  return s.toUpperCase();
}
/** The exact canonical splice validation shared by mutation and explicit review. */
export function canonicalEditSplice(state,payload){
  const start=Number(payload.start),end=Number(payload.end),sequence=dna(payload.sequence,true);
  if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>state.sequence.length)throw new Error('Edit is outside the loaded sequence.');
  if(state.sequence.length+sequence.length-(end-start)>100000)throw new Error('Sequence limit is 100,000 bases.');
  return {start,end,sequence};
}
export const initialState = () => ({
  name: "Untitled genome",
  genome: "hg38",
  chrom: "chr17",
  start: 7668400,
  end: 7668700,
  sequence: "",
  reference: "",
  source: "empty",
  annotations: [],
  deletedAnnotations: [],
  conflictResolutions: [],
  versionBookmarks: [],
  annotationLibrary: [],
  freeformAnnotations: [],
  tracks: [],
  trackIntents: [],
  browseLocation: null,
  overlays: {
    genes: true,
    acetylation: true,
    methylation: true,
    conservation: true,
    crispr: true,
  },
  view: { center: 7668550, span: 300, rotation: 0, sequence2d: true },
  analyses: [],
  models: [],
  designs: [],
  researchRuns: [],
});
export function applyAction(state, action) { return reduceAction(state,action,false); }
// Called only after the private native parent, ACK and output grant are held.
// The original switch/default API remains shared; this copy mode retains only
// immutable scientific aliases and copies the one mutated analysis roster.
export function applyOwnedWorkspaceMetadataAction(state,action){
  if(!Object.isFrozen(state)||!['browse','bookmark','removeBookmark','rename','analysis','research'].includes(action.type))throw Error('Admitted immutable metadata parent required.');
  return reduceAction(state,action,true);
}
function reduceAction(state, action, ownedMetadata) {
  // Copy changed headers/rosters while preserving immutable scientific branches.
  // Annotation updates copy their selected row before changing its fields.
  const s = ownedMetadata?{...state,...(action.type==='analysis'&&Array.isArray(state.analyses)?{analyses:[...state.analyses]}:{})}:['browse', 'view', 'selection', 'overlay', 'edit', 'annotation', 'freeformAnnotation', 'removeFreeformAnnotation', 'removeAnnotation', 'updateAnnotation', 'restoreAnnotation'].includes(action.type)
    ? { ...state, ...(action.type === 'overlay' ? { overlays: { ...state.overlays } } : {}), ...(['annotation','updateAnnotation','restoreAnnotation'].includes(action.type) ? { annotations: [...state.annotations] } : {}) }
    : structuredClone(state),
    p = action.payload || {};
  switch (action.type) {
    case 'browse': {
      s.browseLocation = browseLocation(p, state);
      s.view = applyAction(s, { type: 'view', payload: p.view || { center: (p.start + p.end) / 2, span: p.end - p.start, camera: null } }).view;
      break;
    }
    case 'bookmark': {
      if (typeof p.label !== 'string' || !p.label.trim() || p.label.length > 120) throw new Error('A version label must contain 1–120 characters.');
      if (!Number.isSafeInteger(p.revision) || p.revision < 0) throw new Error('Invalid bookmark revision.');
      const id = p.bookmarkId || action.id;
      if (typeof id !== 'string' || !id || id.length > 100) throw new Error('Invalid bookmark identity.');
      const bookmarks = s.versionBookmarks || [];
      if (bookmarks.length >= 200) throw new Error('Maximum 200 named versions per project.');
      if (bookmarks.some(bookmark => bookmark.id === id)) throw new Error('Version bookmark already exists.');
      s.versionBookmarks = [...bookmarks, { id, label: p.label.trim(), revision: p.revision, author: action.userId, time: action.time }];
      break;
    }
    case 'removeBookmark': {
      if (!(s.versionBookmarks || []).some(bookmark => bookmark.id === p.id)) throw new Error('Version bookmark is unavailable.');
      s.versionBookmarks = s.versionBookmarks.filter(bookmark => bookmark.id !== p.id);
      break;
    }
    case 'conflictResolution': {
      if (typeof p.id !== 'string' || !p.id || p.id.length > 100 || !['keep-current','apply-reviewed'].includes(p.resolution) || !Number.isSafeInteger(p.parentRevision) || p.parentRevision < 0) throw new Error('Invalid conflict resolution.');
      s.conflictResolutions = [...(s.conflictResolutions || []), { id: p.id, resolution: p.resolution, parentRevision: p.parentRevision, operationId: action.id, author: action.userId, time: action.time }];
      break;
    }
    case 'batch': {
      if (!Array.isArray(p.actions) || !p.actions.length || p.actions.length > 1000) throw new Error('Invalid operation transaction.');
      return p.actions.reduce((state, child, index) => applyAction(state, { ...child, id: `${action.id}:${index}`, userId: action.userId }), s);
    }
    case "edit": {
      const {start,end,sequence}=canonicalEditSplice(s,p);
      const revision = reviseSequence(s, { start, end, sequence, ...(p.restoreSegments ? { restoreSegments: p.restoreSegments } : {}) }, action.id || `${sequenceRevision(s).id}:edit`);
      if (s.selection) s.selection = mapSelectionAfterEdit(s.selection, s, action, revision);
      const mapped = s.annotations.map(annotation => mapAnnotation(annotation, s, { start, end, sequence }, revision));
      const deleted=(s.deletedAnnotations||[]).map(annotation=>{
        if(annotation.anchor?.domain==='reference'||annotation.mappingStatus==='deleted-target')return annotation;
        try{return mapAnnotation(restoredAnnotationTarget(annotation,s),s,{start,end,sequence},revision);}
        catch{return {...annotation,mappingStatus:'deleted-target'};}
      });
      s.deletedAnnotations = [...deleted, ...mapped.filter(annotation => annotation.mappingStatus === 'deleted-target')];
      s.annotations = mapped.filter(annotation => annotation.mappingStatus !== 'deleted-target');
      s.sequenceRevision = revision;
      s.sequence =
        s.sequence.slice(0, start) + sequence + s.sequence.slice(end);
      s.tracks = s.tracks.map(t=>{
        if(isImportedTrack(t))return t;
        let eligible=0;
        const features=(t.features||[]).map(f=>{
          if(!workingEvidenceSource(t,f,s,revision))return f;
          eligible++;
          const referenceStart = f.referenceStart ?? f.start, referenceEnd = f.referenceEnd ?? f.end;
          const segments = projectReferenceInterval(revision, referenceStart, referenceEnd).map(segment => ({ ...segment, start: segment.start + s.start, end: segment.end + s.start }));
          return { ...f, referenceStart, referenceEnd, mappedSegments: segments, start: segments[0]?.start ?? f.start, end: segments.at(-1)?.end ?? f.end, mappingStatus: segments.length ? 'source-evidence-mapped-to-draft' : 'unmapped' };
        });
        if(!eligible)return t;
        const next={...t,features};
        if(eligible===features.length)next.mappingStatus='source-evidence-mapped-to-draft';
        else if(next.mappingStatus==='source-evidence-mapped-to-draft')delete next.mappingStatus;
        return next;
      });
      s.end = s.start + s.sequence.length;
      if (p.restoreAnnotations) {
        const ids = new Set(p.restoreAnnotations.map(annotation => annotation.id));
        s.annotations = [...s.annotations.filter(annotation => !ids.has(annotation.id)), ...structuredClone(p.restoreAnnotations).map(annotation => ({ ...annotation, ...(annotation.anchor ? { anchor: { ...annotation.anchor, revision: revision.id } } : {}) }))];
        s.deletedAnnotations = s.deletedAnnotations.filter(annotation => !ids.has(annotation.id));
      }
      break;
    }
    case "annotation": {
      const kind = p.kind || 'highlight';
      if (!['pin', 'text', 'highlight', 'locus-sketch'].includes(kind)) throw new Error('Unknown annotation kind.');
      const anchor = annotationAnchor(s, { ...p, ...p.anchor, kind: kind === 'pin' || p.anchor?.kind === 'boundary' ? 'boundary' : 'interval' }, kind);
      if (p.label !== undefined && (typeof p.label !== 'string' || p.label.length > 2000)) throw new Error('Annotation text is limited to 2,000 characters.');
      if (kind === 'locus-sketch') validateSketch(p);
      s.annotations.push({
        id: action.id,
        kind, anchor, status: 'open', mappingStatus: 'mapped', hidden: false,
        start: anchor.start,
        end: anchor.end,
        label: p.label || '',
        color: /^#[\da-f]{6}$/i.test(p.color) ? p.color : "#66dfb1",
        author: action.userId,
        ...(kind === 'locus-sketch' ? { points: p.points, plane: p.plane, style: p.style || {} } : {}),
        presentation: validPresentation(p.presentation),
        ...(p.provenance ? {provenance:normalizeAnnotationProvenance(p.provenance)} : {}),
      });
      break;
    }
    case 'updateAnnotation': {
      const index = s.annotations.findIndex(annotation => annotation.id === p.id);
      if (index < 0) throw new Error('Annotation is unavailable. Restore it before editing.');
      const annotation = { ...s.annotations[index] };
      s.annotations[index] = annotation;
      if (p.label !== undefined) { if (typeof p.label !== 'string' || p.label.length > 2000) throw new Error('Invalid annotation text.'); annotation.label = p.label; }
      if (p.color !== undefined) { if (!/^#[\da-f]{6}$/i.test(p.color)) throw new Error('Invalid annotation color.'); annotation.color = p.color; }
      if (p.status !== undefined) { if (!['open','resolved'].includes(p.status)) throw new Error('Invalid annotation status.'); annotation.status = p.status; }
      if (p.hidden !== undefined) annotation.hidden = Boolean(p.hidden);
      if (p.presentation !== undefined) annotation.presentation = validPresentation(p.presentation);
      if (p.anchor) { annotation.anchor = annotationAnchor(s, p.anchor, annotation.kind, annotation.anchor); annotation.start = annotation.anchor.start; annotation.end = annotation.anchor.end; annotation.mappingStatus = 'mapped'; }
      annotation.updatedBy = action.userId;
      break;
    }
    case "removeAnnotation": {
      const annotation = s.annotations.find(a => a.id === p.id);
      if (annotation) s.deletedAnnotations = [...(s.deletedAnnotations || []), { ...annotation, anchor:annotation.anchor||createAnchor(s,{...annotation,kind:annotation.kind==='pin'?'boundary':'interval',boundary:annotation.start}), status: 'deleted' }];
      s.annotations = s.annotations.filter((a) => a.id !== p.id);
      break;
    }
    case 'restoreAnnotation': {
      const annotation = (s.deletedAnnotations || []).find(a => a.id === p.id);
      if (!annotation) throw new Error('Deleted annotation is unavailable.');
      if (p.restoreStatus !== undefined && !['open','resolved'].includes(p.restoreStatus)) throw new Error('Invalid annotation restoration status.');
      const restored = { ...(p.anchor?annotation:restoredAnnotationTarget(annotation,s)), status: p.restoreStatus ?? 'open' };
      if (p.anchor) { restored.anchor = annotationAnchor(s, p.anchor, restored.kind, restored.anchor); restored.start = restored.anchor.start; restored.end = restored.anchor.end; restored.mappingStatus = 'mapped'; }
      s.annotations.push(restored);
      s.deletedAnnotations = s.deletedAnnotations.filter(a => a.id !== p.id);
      break;
    }
    case "freeformAnnotation": {
      const anchor = p.anchor;
      if (!anchor || typeof anchor.genome !== "string" || !anchor.genome || anchor.genome.length > 80 ||
        typeof anchor.chrom !== "string" || !anchor.chrom || anchor.chrom.length > 80 ||
        !["sequence", "chromosome", "genome"].includes(anchor.sceneLevel) ||
        !Number.isFinite(anchor.center) || Math.abs(anchor.center) > 1e12 ||
        !Number.isFinite(anchor.span) || anchor.span < 12 || anchor.span > 5e9)
        throw new Error("Freeform annotations require a valid viewport anchor.");
      if (!Array.isArray(p.points) || p.points.length < 2 || p.points.length > 1024 ||
        !p.points.every(point => Array.isArray(point) && point.length === 2 && point.every(value => Number.isFinite(value) && value >= 0 && value <= 1)))
        throw new Error("Freeform strokes require 2–1024 normalized viewport points.");
      if (p.label !== undefined && (typeof p.label !== "string" || p.label.length > 200))
        throw new Error("Freeform annotation labels must be at most 200 characters.");
      if (typeof p.color !== "string" || !/^#[\da-f]{6}$/i.test(p.color))
        throw new Error("Freeform annotations require a hex color.");
      if ((s.freeformAnnotations || []).length >= 200)
        throw new Error("Maximum 200 freeform annotations per workspace.");
      s.freeformAnnotations = [...(s.freeformAnnotations || []), {
        id: action.id, author: action.userId, color: p.color, label: (p.label || "").trim(),
        points: p.points.map(point => [...point]),
        anchor: Object.fromEntries(["genome", "chrom", "sceneLevel", "center", "span"].map(key => [key, anchor[key]])),
      }];
      break;
    }
    case "removeFreeformAnnotation":
      s.freeformAnnotations = (s.freeformAnnotations || []).filter(annotation => annotation.id !== p.id);
      break;
    case "overlay":
      if (
        (!(p.key in s.overlays) && !s.tracks.some((t) => t.id === p.key)) ||
        typeof p.enabled !== "boolean"
      )
        throw new Error("Unknown overlay.");
      s.overlays[p.key] = p.enabled;
      break;
    case "track": {
      const restore=action.importRestore;
      if(restore!==undefined){
        const intents=s.trackIntents||[];
        if(!isImportedTrack(p)||restore?.schema!==1||!Number.isSafeInteger(restore.index)||restore.index<0||restore.index>s.tracks.length||typeof restore.intentsPresent!=='boolean'||!Number.isSafeInteger(restore.intentIndex)||restore.intentIndex < -1||restore.intentIndex>intents.length||!restore.intentsPresent&&restore.intentIndex!==-1||typeof restore.overlayPresent!=='boolean'||restore.overlayPresent&&typeof restore.overlayValue!=='boolean'||!restore.overlayPresent&&restore.overlayValue!==null||restore.intentIndex>=0&&(!restore.intent||typeof restore.intent!=='object'||Array.isArray(restore.intent)||restore.intent.id!==p.id)||restore.intentIndex===-1&&restore.intent!==null)throw new Error('Invalid imported track restoration metadata.');
        if(s.tracks.some(track=>track.id===p.id)||intents.some(intent=>intent.id===p.id))throw new Error('Imported track restoration conflicts with an existing record.');
        s.tracks.splice(restore.index,0,structuredClone(p));
        if(restore.intentIndex>=0){s.trackIntents=[...intents];s.trackIntents.splice(restore.intentIndex,0,structuredClone(restore.intent));}
        else if(!restore.intentsPresent&&!intents.length)delete s.trackIntents;
        if(restore.overlayPresent)s.overlays[p.id]=restore.overlayValue;else delete s.overlays[p.id];
        break;
      }
      s.tracks = [...s.tracks.filter((t) => t.id !== p.id), p];
      s.trackIntents = [...(s.trackIntents || s.tracks).filter(t => t.id !== p.id).map(({features,vcfDataset, ...intent}) => intent), Object.fromEntries(Object.entries(p).filter(([key]) => !['features','vcfDataset','warnings','completeness','status','error'].includes(key)))];
      s.overlays[p.id] = true;
      break;
    }
    case "removeTrack":
      s.tracks = s.tracks.filter((t) => t.id !== p.id);
      s.trackIntents = (s.trackIntents || []).filter(t => t.id !== p.id);
      delete s.overlays[p.id];
      break;
    case "selection": {
      const sourceContext=inspectionSelectionContext(p);
      if (p.kind === 'interval-set') {
        if (!Array.isArray(p.intervals) || p.intervals.length < 1 || p.intervals.length > 100) throw new Error('Choose 1–100 exact disjoint intervals.');
        const intervals = p.intervals.map(interval => createAnchor(s, { ...interval, kind: 'interval', strand: p.strand || '+' })).sort((left, right) => left.start - right.start);
        if (intervals.some((interval, index) => index > 0 && interval.start < intervals[index - 1].end)) throw new Error('Interval-set selections must not overlap.');
        s.selection = { kind: 'interval-set', targetKind: 'interval-set', domain: 'project', assembly: s.genome, contig: s.chrom, revision: sequenceRevision(s).id, strand: p.strand || '+', intervals, focusOwner: String(p.focusOwner || 'scene').slice(0, 80), name: String(p.name || '').slice(0, 200) };
      } else s.selection = p.kind ? {
        ...createAnchor(s, { ...p, kind: p.kind === 'boundary' ? 'boundary' : 'interval' }),
        targetKind: p.kind, focusOwner: String(p.focusOwner || 'scene'), name: String(p.name || '').slice(0,200),
      } : {
        start: p.start,
        end: p.end,
        name: String(p.name || "").slice(0, 200),
        ...(sourceContext?{sourceContext}:{}),
      };
      break;
    }
    case "view": {
      const pinnedCards = p.pinnedCards === undefined ? undefined : pinnedCardSnapshots(p.pinnedCards);
      if (p.strand !== undefined && !['+','-'].includes(p.strand)) throw new Error('Invalid strand.');
      if (p.theme !== undefined && !['dark','light'].includes(p.theme)) throw new Error('Invalid theme.');
      if (p.layout !== undefined && !['immersive','conventional'].includes(p.layout)) throw new Error('Invalid layout.');
      if (p.dockHeight !== undefined && (!Number.isFinite(p.dockHeight) || p.dockHeight < 20 || p.dockHeight > 50)) throw new Error('Dock height must be 20–50 percent.');
      if (p.geneView !== undefined && typeof p.geneView !== "boolean") throw new Error("Invalid gene view.");
      if (p.sceneLevel !== undefined && !["sequence", "chromosome", "genome"].includes(p.sceneLevel)) throw new Error("Invalid scene level.");
      if (p.camera != null && (!["position", "target"].every(key => Array.isArray(p.camera[key]) && p.camera[key].length === 3 && p.camera[key].every(value => Number.isFinite(value) && Math.abs(value) < 100000)))) throw new Error("Invalid camera view.");
      if (p.samples !== undefined) {
        if (!Array.isArray(p.samples) || p.samples.length > 256)
          throw new Error("A view gesture supports at most 256 samples.");
        let previous = -Infinity;
        for (const sample of p.samples) {
          if (!sample || !Number.isFinite(sample.time) || sample.time < previous)
            throw new Error("View samples must have ordered timestamps.");
          previous = sample.time;
          for (const key of ["center", "span", "rotation"])
            if (!Number.isFinite(sample[key]) || Math.abs(sample[key]) > 1e12)
              throw new Error("Invalid view gesture sample.");
        }
      }
      for (const k of ["center", "span", "rotation"])
        if (
          p[k] !== undefined &&
          (!Number.isFinite(p[k]) || Math.abs(p[k]) > 1e12)
        )
          throw new Error("Invalid view.");
      s.view = {
        ...s.view,
        ...Object.fromEntries(
          Object.entries(p).filter(([k]) =>
            ["center", "span", "rotation", "sequence2d", "panel", "sceneLevel", "camera", "geneView", "strand", "theme", "dockOpen", "dockHeight", "layout", "reducedMotion", "pinnedCards"].includes(k),
          ),
        ),
      };
      s.view.span = Math.max(12, Math.min(5e9, s.view.span));
      if (pinnedCards !== undefined) s.view.pinnedCards = pinnedCards;
      break;
    }
    case "load": {
      s.browseLocation = null;
      s.selection = null;
      const referenceAnnotations = s.annotations.filter(annotation => annotation.anchor?.domain === 'reference');
      const projectAnnotations = s.annotations.filter(annotation => annotation.anchor?.domain !== 'reference');
      const library = [...(s.annotationLibrary || [])];
      const previousRegion = library.findIndex(region => region.genome === s.genome && region.chrom === s.chrom && region.start === s.start && region.sequence === s.sequence);
      if (projectAnnotations.length || previousRegion >= 0) {
        const saved = { genome: s.genome, chrom: s.chrom, start: s.start, sequence: s.sequence, sequenceRevision: sequenceRevision(s), reference: s.reference, annotations: structuredClone(projectAnnotations) };
        const existing = previousRegion;
        if (existing >= 0) library[existing] = saved;
        else {
          if (library.length >= 50) throw new Error("Saved annotation region limit reached. Export your workspace before opening another annotated region.");
          library.push(saved);
        }
      }
      s.annotationLibrary = library;
      s.sequence = dna(p.sequence, true);
      s.reference = s.sequence;
      s.genome = p.genome;
      s.chrom = p.chrom;
      s.start = p.start;
      s.end = p.start + s.sequence.length;
      s.source = p.source;
      s.sourceManifest = p.manifest || p.sourceManifest ? structuredClone(p.manifest || p.sourceManifest) : null;
      s.syntheticReference = p.source === "SIMULATED" && p.syntheticReference ? structuredClone(p.syntheticReference) : null;
      s.warnings = Array.isArray(p.warnings) ? p.warnings.map(String).slice(0, 100) : [];
      s.sequenceRevision = sequenceRevision({ ...s, sequenceRevision: null }, action.id || `load:${s.genome}:${s.chrom}:${s.start}`);
      s.tracks = p.tracks || [];
      s.trackIntents = (s.trackIntents || []).length ? s.trackIntents : s.tracks.map(({features,vcfDataset, ...intent}) => intent);
      s.annotations = [...referenceAnnotations, ...structuredClone(library.find(region => region.genome === s.genome && region.chrom === s.chrom && region.start === s.start && region.sequence === s.sequence)?.annotations || [])];
      const savedRegion = library.find(region => region.genome === s.genome && region.chrom === s.chrom && region.start === s.start && region.sequence === s.sequence);
      if (savedRegion?.sequenceRevision) { s.sequenceRevision = structuredClone(savedRegion.sequenceRevision); s.reference = savedRegion.reference; }
      s.view = {
        ...s.view,
        center: s.start + s.sequence.length / 2,
        span: Math.max(12, s.sequence.length),
        geneView: false,
      };
      // A navigation load and its framing are one durable event. Reuse the
      // lightweight view reducer so imported values receive identical validation.
      if (p.view !== undefined) s.view = applyAction(s, { type: "view", payload: p.view }).view;
      break;
    }
    case "rename":
      if (typeof p.name !== "string" || !p.name.trim() || p.name.length > 120)
        throw new Error("Invalid name.");
      s.name = p.name.trim();
      break;
    case "analysis":
      if (!p.kind || JSON.stringify(p).length > 8000000)
        throw new Error("Analysis too large.");
      s.analyses.push({ id: action.id, ...p });
      break;
    case "training":
      s.models = [...(s.models || []).filter((m) => m.id !== p.id), p];
      break;
    case "generation":
      s.designs = [...(s.designs || []), { id: action.id, ...p }];
      break;
    case "research":
      s.researchRuns = [...(s.researchRuns || []), { id: action.id, ...p }];
      break;
    case "restore":
      if (!p.state) throw new Error("Missing revision.");
      return { ...structuredClone(p.state), versionBookmarks: structuredClone(state.versionBookmarks || []) };
    default:
      throw new Error("Unknown action.");
  }
  return s;
}
export function replay(initial, events, index = events.length) {
  return events
    .slice(0, index)
    .reduce((s, e) => applyAction(s, e), structuredClone(initial));
}

/** Interpolate a recorded gesture without changing its final replay state. */
export function gestureView(samples, elapsed, initialView) {
  if (!samples?.length) return initialView;
  const target = samples[0].time + elapsed;
  let previous = { ...initialView, time: samples[0].time };
  for (const sample of samples) {
    if (sample.time >= target) {
      const fraction = sample.time === previous.time ? 1 :
        Math.max(0, Math.min(1, (target - previous.time) / (sample.time - previous.time)));
      return { ...initialView, ...previous,
        ...Object.fromEntries(["center", "span", "rotation"].map((key) =>
          [key, previous[key] + (sample[key] - previous[key]) * fraction])),
      };
    }
    previous = sample;
  }
  return { ...initialView, ...samples.at(-1) };
}
export function transformEdit(payload, events) {
  let p = { ...payload };
  for (const e of events) {
    if (e.type === 'batch') { p = transformEdit(p, e.payload.actions); continue; }
    if (["load", "restore"].includes(e.type))
      throw new Error("The region changed. Review and retry your edit.");
    if (e.type !== "edit") continue;
    const q = e.payload,
      delta = q.sequence.length - (q.end - q.start);
    if (q.end <= p.start) {
      p.start += delta;
      p.end += delta;
    } else if (q.start < p.end || (q.start === p.start && p.start === p.end))
      throw new Error(
        "Another collaborator edited this range. Review and retry.",
      );
  }
  return p;
}

/** Map a local typed selection, or legacy absolute interval, without following another user's selection. */
export function mapSelectionAfterEdit(selection, stateBefore, event, nextRevision) {
  if (!selection || ['load', 'restore'].includes(event.type)) return null;
  if (event.type === 'batch') {
    let result = selection, state = stateBefore;
    for (const [index, child] of event.payload.actions.entries()) {
      const operation = { ...child, id: `${event.id}:${index}`, userId: event.userId };
      result = mapSelectionAfterEdit(result, state, operation);
      state = applyAction(state, operation);
    }
    return result;
  }
  if (event.type !== 'edit') return structuredClone(selection);
  const inspectionContext=inspectionSelectionContext(selection);
  if(inspectionContext)return {...structuredClone(selection),sourceContext:inspectionContext};
  const revision = nextRevision || reviseSequence(stateBefore, event.payload, event.id || `${sequenceRevision(stateBefore).id}:edit`);
  if (selection.kind === 'interval-set') {
    const intervals = selection.intervals.map(interval => mapSelectionAfterEdit(interval, stateBefore, event, revision)).filter(Boolean);
    return intervals.length ? { ...selection, revision: revision.id, intervals } : null;
  }
  const legacy = !selection.kind;
  const start = selection.start - (legacy ? stateBefore.start : 0), end = selection.end - (legacy ? stateBefore.start : 0);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > stateBefore.sequence.length) return null;
  const anchor = selection.domain === 'project' && selection.segments ? selection : createAnchor(stateBefore, { ...selection, start, end, kind: start === end ? 'boundary' : 'interval', boundary: start });
  const mapped = mapAnnotation({ start, end, anchor }, stateBefore, event.payload, revision);
  if (mapped.mappingStatus === 'deleted-target') return null;
  return legacy ? { ...selection, start: stateBefore.start + mapped.start, end: stateBefore.start + mapped.end } : { ...selection, ...mapped.anchor, mappingStatus: mapped.mappingStatus };
}

/** Server-generated inverse data, never accepted directly from an untrusted client. */
export function inverseAction(state, event) {
  const p = event.payload || {};
  // New imported datasets are reversible document decisions. Do not extend this
  // to replacing provider tracks, whose loaded cache/intent policies differ.
  if (event.type === 'track' && isImportedTrack(p) && !state.tracks.some(track => track.id === p.id))
    return { type: 'removeTrack', payload: { id: p.id } };
  if (event.type === 'removeTrack') {
    const track = state.tracks.find(track => track.id === p.id);
    if (track && isImportedTrack(track)) {
      const intentIndex=(state.trackIntents||[]).findIndex(intent=>intent.id===p.id);
      return { type: 'track', payload: structuredClone(track), importRestore:{schema:1,index:state.tracks.indexOf(track),intentsPresent:Object.hasOwn(state,'trackIntents'),intentIndex,intent:intentIndex<0?null:structuredClone(state.trackIntents[intentIndex]),overlayPresent:Object.hasOwn(state.overlays,p.id),overlayValue:state.overlays[p.id]??null} };
    }
  }
  if (event.type === 'bookmark') return { type: 'removeBookmark', payload: { id: p.bookmarkId || event.id } };
  if (event.type === 'removeBookmark') {
    const bookmark = (state.versionBookmarks || []).find(item => item.id === p.id);
    return bookmark ? { type: 'bookmark', payload: { bookmarkId: bookmark.id, label: bookmark.label, revision: bookmark.revision } } : null;
  }
  if (event.type === 'batch') {
    const inverses = []; let next = state;
    for (const [index, action] of p.actions.entries()) {
      const inverse = inverseAction(next, action);
      if (!inverse) return null;
      inverses.unshift(inverse);
      next = applyAction(next, { ...action, id: `${event.id}:${index}`, userId: event.userId });
    }
    return { type: 'batch', payload: { actions: inverses } };
  }
  if (event.type === 'edit') return { type: 'edit', payload: { start: p.start, end: p.start + p.sequence.length, sequence: state.sequence.slice(p.start, p.end), restoreSegments: sliceSegments(sequenceRevision(state).segments, p.start, p.end), restoreAnnotations: structuredClone(state.annotations.filter(a => a.anchor?.domain !== 'reference' && (a.end > p.start && a.start < p.end || a.anchor?.kind === 'boundary' && a.start >= p.start && a.start <= p.end))) } };
  if (event.type === 'annotation') return { type: 'removeAnnotation', payload: { id: event.id } };
  if (event.type === 'removeAnnotation') return { type: 'restoreAnnotation', payload: { id: p.id, restoreStatus: state.annotations.find(annotation=>annotation.id===p.id)?.status==='resolved'?'resolved':'open' } };
  if (event.type === 'restoreAnnotation') return { type: 'removeAnnotation', payload: { id: p.id } };
  if (event.type === 'updateAnnotation') {
    const annotation = state.annotations.find(a => a.id === p.id);
    return annotation ? { type: 'updateAnnotation', payload: structuredClone(annotation) } : null;
  }
  if (event.type === 'freeformAnnotation') return { type: 'removeFreeformAnnotation', payload: { id: event.id } };
  if (event.type === 'rename') return { type: 'rename', payload: { name: state.name } };
  return null;
}

function changedTrackTarget(event,id){
  if(['load','restore'].includes(event.type))return true;
  if(['track','removeTrack'].includes(event.type)&&event.payload?.id===id)return true;
  return event.type==='batch'&&(event.payload?.actions||[]).some(child=>changedTrackTarget(child,id));
}
/** Choose only the actor's latest undoable document transaction; reject overlapping newer work. */
export function prepareUndo(events, actor, { redo = false, initialState: undoInitialState } = {}) {
  const undone = new Set(events.filter(event => event.undoOf).flatMap(event => [event.undoOf, ...(event.undoGroup || [])]));
  const redone = new Set(events.filter(event => event.redoOf).map(event => event.redoOf));
  const target = [...events].reverse().find(event => event.userId === actor && event.inverse && (redo ? event.undoOf && !redone.has(event.id) : !event.undoOf && !undone.has(event.id)));
  if (!target) throw new Error(redo ? 'Nothing to redo.' : 'Nothing to undo.');
  const capturedInverse=event=>{
    const inverse=structuredClone(event.inverse);
    const missing=operation=>operation.type==='restoreAnnotation'&&operation.payload?.restoreStatus===undefined||operation.type==='batch'&&(operation.payload?.actions||[]).some(missing);
    // Old callers retain their existing semantics. The authoritative server
    // supplies the initial document; do not guess legacy state from last edits.
    if(undoInitialState===undefined||!missing(inverse))return inverse;
    const review=()=>{throw new Error('Legacy annotation status could not be recovered safely. Review the original annotation before restoring.');};
    const index=events.indexOf(event);if(index<0)review();
    let before;try{before=replay(undoInitialState,events,index);}catch{review();}
    const removed=new Map();
    const visit=operation=>{
      if(operation.type==='batch'){
        if(!Array.isArray(operation.payload?.actions))review();
        operation.payload.actions.forEach((child,childIndex)=>visit({...child,id:`${operation.id}:${childIndex}`,userId:operation.userId}));return;
      }
      if(operation.type==='removeAnnotation'){
        const matches=before.annotations.filter(annotation=>annotation.id===operation.payload?.id);
        if(matches.length!==1||!['open','resolved'].includes(matches[0].status))review();
        const values=removed.get(matches[0].id)||[];values.push(matches[0].status);removed.set(matches[0].id,values);
      }
      try{before=applyAction(before,operation);}catch{review();}
    };
    visit(event);
    const enrich=operation=>{
      if(operation.type==='batch'){operation.payload.actions.forEach(enrich);return;}
      if(operation.type==='restoreAnnotation'&&operation.payload?.restoreStatus===undefined){const values=removed.get(operation.payload.id);if(values?.length!==1)review();operation.payload.restoreStatus=values[0];}
    };
    enrich(inverse);return inverse;
  };
  const transactionId = target.payload?.transactionId;
  const group = !redo && transactionId ? events.filter(event => event.userId === actor && event.payload?.transactionId === transactionId && event.inverse && !undone.has(event.id)) : [target];
  if (group.length > 1 || target.inverse.type === 'batch') {
    const first = events.indexOf(group[0]), last = events.indexOf(group.at(-1));
    if (events.slice(first, last + 1).some(event => event.type === 'edit' && !group.includes(event))) throw new Error('Grouped undo conflicts with interleaved collaborator edits. Review both proposals.');
    let later = structuredClone(events.slice(last + 1));
    const inverses = group.length > 1 ? [...group].reverse().map(capturedInverse) : capturedInverse(target).payload.actions;
    const actions = inverses.map(inverse => {
      if (inverse.type !== 'edit') {
        if (later.some(event => !['view','selection','overlay'].includes(event.type))) throw new Error('Transaction undo conflicts with newer document changes.');
        return inverse;
      }
      const originalStart = inverse.payload.start;
      inverse.payload = transformEdit(inverse.payload, later);
      if (inverse.payload.restoreAnnotations?.length && later.some(event => !['view','selection','overlay'].includes(event.type))) throw new Error('Annotation mapping requires review before grouped undo.');
      const offset = inverse.payload.start - originalStart;
      inverse.payload.restoreAnnotations = (inverse.payload.restoreAnnotations || []).map(annotation => ({ ...annotation, start: annotation.start + offset, end: annotation.end + offset }));
      later = later.map(event => event.type === 'edit' ? { ...event, payload: transformEdit(event.payload, [inverse]) } : event);
      return inverse;
    });
    return { type: 'batch', payload: { actions }, [redo ? 'redoOf' : 'undoOf']: target.id, ...(!redo ? { undoGroup: group.map(event => event.id) } : {}) };
  }
  const later = events.slice(events.indexOf(target) + 1);
  let inverse = capturedInverse(target);
  if(['track','removeTrack'].includes(inverse.type)&&later.some(event=>changedTrackTarget(event,inverse.payload.id)))throw new Error('Imported track undo conflicts with newer changes to this record.');
  if (inverse.type === 'edit') {
    const before = inverse.payload.start;
    inverse.payload = transformEdit(inverse.payload, later);
    const shift = inverse.payload.start - before;
    inverse.payload.restoreAnnotations = (inverse.payload.restoreAnnotations || []).map(annotation => {
      if (later.some(event => event.payload?.id === annotation.id || event.type === 'edit' && event.payload.start < annotation.end && event.payload.end > annotation.start)) throw new Error('Undo conflicts with later annotation changes. Review both proposals.');
      return { ...annotation, start: annotation.start + shift, end: annotation.end + shift, anchor: annotation.anchor ? { ...annotation.anchor, start: annotation.start + shift, end: annotation.end + shift, ...(annotation.anchor.kind === 'boundary' ? { boundary: annotation.start + shift } : {}) } : annotation.anchor };
    });
  } else if (later.some(event => ['load','restore'].includes(event.type) || (inverse.payload.id || inverse.payload.bookmarkId) && event.payload?.id === (inverse.payload.id || inverse.payload.bookmarkId) || event.type === 'edit' && ['restoreAnnotation','updateAnnotation'].includes(inverse.type))) throw new Error('Undo conflicts with newer changes. Review both proposals.');
  return { ...inverse, [redo ? 'redoOf' : 'undoOf']: target.id };
}
