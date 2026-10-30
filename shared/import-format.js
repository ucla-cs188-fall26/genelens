import {normalizeEvidence,recordFingerprint} from './evidence.js';
import { applyAction, initialState } from './model.js';
import { createReferenceAnchor } from './coordinate-model.js';
import { browseLocation } from './browsing.js';
import { assembleImportedTranscripts, importedTranscriptFeatures } from './transcript-model.js';
import {parseVcfImport} from './vcf-import.js';
import {validateCompactVcfStructure} from './vcf-archive-validation.js';
import {isLargeProjectArchive,assertArchiveBounds,validateArchiveSupplements,ARCHIVE_LIMITS} from './archive-format.js';
import {archiveWorkspaceProjection,archiveCurrentSectionsProjection,CATALOG_ARCHIVE_SCHEMA} from './archive-catalog.js';
import {preflightArchiveAncestor} from './archive-ancestors.js';
import {inspectionSelectionContext} from './selection-source-context.js';
import {validateAnnotationTombstone} from './annotation-restoration.js';
export const IMPORT_FORMATS = ['fasta','bed','gff3','gtf','vcf','project'];
export const PROJECT_EVENT_TYPES = new Set(['browse','bookmark','removeBookmark','conflictResolution','batch','edit','annotation','updateAnnotation','removeAnnotation','restoreAnnotation','freeformAnnotation','removeFreeformAnnotation','overlay','track','removeTrack','selection','view','load','rename','analysis','training','generation','research','restore']);
const fail=(message,line)=>{throw new Error(`${line?`Line ${line}: `:''}${message}`);};
function safeJson(value,depth=0,budget={nodes:0}){
  if(++budget.nodes>1_000_000||depth>48)fail('Project exceeds the supported object budget.');
  if(value===null||typeof value==='boolean')return;
  if(typeof value==='number'){if(!Number.isFinite(value))fail('Project numbers must be finite.');return;}
  if(typeof value==='string'){if(value.length>1_000_000)fail('Project text field exceeds the supported size.');return;}
  if(typeof value!=='object'||(!Array.isArray(value)&&![Object.prototype,null].includes(Object.getPrototypeOf(value))))fail('Project contains a non-JSON value.');
  for(const [key,item] of Object.entries(value)){if(['__proto__','prototype','constructor'].includes(key))fail('Unsafe project object key.');safeJson(item,depth+1,budget);}
}
function bounds(contig,start,end,options,line,allowBoundary=false){
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||!allowBoundary&&end===start)fail('Invalid interval.',line);
  if(options.minimums&&start<options.minimums[contig])fail('Interval precedes original baseline.',line);
  if(options.contigs){const size=options.contigs[contig];if(!Number.isSafeInteger(size))fail(`Unknown reference contig ${contig}.`,line);if(end>size)fail('Interval exceeds reference length.',line);}
}
export function validateProjectBundle(bundle){
  if(!bundle||typeof bundle!=='object'||Array.isArray(bundle))fail('Expected a BioLens project object.');
  if(isLargeProjectArchive(bundle)){assertArchiveBounds(bundle);validateArchiveSupplements(bundle);}else safeJson(bundle);
  const projected=bundle?.archive?.schema===CATALOG_ARCHIVE_SCHEMA?archiveWorkspaceProjection(bundle):bundle.workspace||bundle;
  if(bundle?.archive?.schema===CATALOG_ARCHIVE_SCHEMA){archiveCurrentSectionsProjection(bundle.archive);for(const entry of bundle.archive.ancestorPool||[])preflightArchiveAncestor(bundle.archive,entry.id);}
  validateCompactVcfStructure(bundle,{nodeLimit:isLargeProjectArchive(bundle)?ARCHIVE_LIMITS.nodes:1_000_000});
  if(!isLargeProjectArchive(bundle)&&JSON.stringify(bundle).length>10_000_000)fail('Project exceeds the 10 MB import limit.');
  if(bundle.format&&bundle.format!=='biolens-project')fail('Unrecognized project format.');
  const state=projected.state;
  if(!state||typeof state.sequence!=='string'||state.sequence.length>100000||!/^[ACGTRYSWKMBDHVN]*$/i.test(state.sequence))fail('Project sequence is missing, invalid, or exceeds 100,000 bases.');
  if(state.reference!==undefined&&(typeof state.reference!=='string'||state.reference.length>100000||!/^[ACGTRYSWKMBDHVN]*$/i.test(state.reference)))fail('Project reference sequence is invalid.');
  if(!Number.isSafeInteger(state.start)||state.start<0||typeof state.chrom!=='string'||typeof state.genome!=='string')fail('Project reference identity is invalid.');
  if(!Array.isArray(state.annotations))fail('Project annotations must be an array.');
  if(state.versionBookmarks!==undefined){
    if(!Array.isArray(state.versionBookmarks)||state.versionBookmarks.length>200)fail('Invalid or oversized version bookmarks.');
    const bookmarkIds=new Set();
    for(const bookmark of state.versionBookmarks){
      if(!bookmark||typeof bookmark.id!=='string'||!bookmark.id||bookmark.id.length>100||bookmarkIds.has(bookmark.id)||typeof bookmark.label!=='string'||!bookmark.label.trim()||bookmark.label.length>120||!Number.isSafeInteger(bookmark.revision)||bookmark.revision<0||typeof bookmark.author!=='string'||!Number.isFinite(bookmark.time))fail('Invalid version bookmark.');
      bookmarkIds.add(bookmark.id);
    }
  }
  const hydrated = { ...initialState(), ...state };
  if (state.browseLocation) browseLocation(state.browseLocation, state);
  if(state.view!==undefined){
    if(!state.view||typeof state.view!=='object'||Array.isArray(state.view))fail('Invalid project view.');
    if(state.view.span!==undefined&&(!Number.isFinite(state.view.span)||state.view.span<12||state.view.span>5e9))fail('Invalid project view span.');
    for(const key of ['sequence2d','dockOpen','reducedMotion'])if(state.view[key]!==undefined&&typeof state.view[key]!=='boolean')fail(`Invalid project view ${key}.`);
    applyAction(hydrated,{type:'view',payload:state.view});
  }
  if(state.selection){
    if(typeof state.selection!=='object'||Array.isArray(state.selection))fail('Invalid project selection.');
    inspectionSelectionContext(state.selection);
    if(state.selection.kind)applyAction(hydrated,{type:'selection',payload:state.selection});
    else if(!Number.isSafeInteger(state.selection.start)||!Number.isSafeInteger(state.selection.end)||state.selection.start<0||state.selection.end<state.selection.start)fail('Invalid project selection.');
  }
  if(state.sequenceRevision){
    const revision=state.sequenceRevision;
    if(typeof revision.id!=='string'||!Array.isArray(revision.segments)||revision.segments.length>200000)fail('Invalid sequence revision.');
    let length=0;
    for(const segment of revision.segments){if(!segment||typeof segment.id!=='string'||!Number.isSafeInteger(segment.offset)||segment.offset<0||!Number.isSafeInteger(segment.length)||segment.length<=0||segment.referenceStart!=null&&(!Number.isSafeInteger(segment.referenceStart)||segment.referenceStart<0)||segment.orientation!=='+' )fail('Invalid stable sequence segment.');length+=segment.length;}
    if(length!==state.sequence.length)fail('Sequence revision segments do not cover the working sequence.');
  }
  for(const key of ['annotations','deletedAnnotations','freeformAnnotations','tracks','annotationLibrary','analyses','models','designs','researchRuns'])if(state[key]!==undefined&&(!Array.isArray(state[key])||state[key].length>10000))fail(`Invalid or oversized project ${key}.`);
  for(const annotation of state.annotations){const reference=annotation?.anchor?.domain==='reference';if(!annotation||typeof annotation.id!=='string'||!Number.isSafeInteger(annotation.start)||!Number.isSafeInteger(annotation.end)||annotation.start<0||annotation.end<annotation.start||!reference&&annotation.end>state.sequence.length)fail('Invalid project annotation interval.');if(annotation.label!==undefined&&(typeof annotation.label!=='string'||annotation.label.length>2000))fail('Invalid project annotation text.');
    if(reference){createReferenceAnchor(annotation.anchor);if(annotation.kind!=='highlight'||annotation.start!==annotation.anchor.start||annotation.end!==annotation.anchor.end)fail('Invalid reference highlight.');}
    else if(annotation.anchor){const a=annotation.anchor;if(!['interval','boundary'].includes(a.kind)||a.domain!=='project'||a.assembly!==state.genome||a.contig!==state.chrom||a.start!==annotation.start||a.end!==annotation.end||!['+','-'].includes(a.strand)||!Array.isArray(a.segments)||a.kind==='boundary'&&a.boundary!==a.start)fail('Invalid project annotation anchor.');}
    if(annotation.kind==='locus-sketch'&&(!Array.isArray(annotation.points)||annotation.points.length<2||annotation.points.length>4096||!annotation.points.every(point=>Array.isArray(point)&&point.length>=2&&point.length<=3&&point.every(Number.isFinite))||!annotation.plane||!Array.isArray(annotation.plane.origin)||annotation.plane.origin.length!==3||!Array.isArray(annotation.plane.quaternion)||annotation.plane.quaternion.length!==4))fail('Invalid project locus sketch.');
  }
  for(const track of state.tracks||[]){if(!track||typeof track.id!=='string'||!Array.isArray(track.features)||track.features.length>100000)fail('Invalid project track.');for(const record of track.features){if(!record||!Number.isSafeInteger(record.start)||!Number.isSafeInteger(record.end)||record.start<0||record.end<record.start)fail('Invalid project evidence interval.');}}
  const annotationIds=new Set();
  for(const annotation of [...state.annotations,...(state.deletedAnnotations||[])]){if(annotationIds.has(annotation?.id))fail('Duplicate active or deleted annotation identity.');annotationIds.add(annotation?.id);}
  for(const annotation of state.deletedAnnotations||[])validateAnnotationTombstone(annotation);
  const events=projected.events||[];
  if(!Array.isArray(events)||events.length>10000)fail('Project history exceeds 10,000 operations.');
  if((state.versionBookmarks||[]).some(bookmark=>bookmark.revision>events.length))fail('Version bookmark targets unavailable project history.');
  const ids=new Set();
  const validateOperation=(event,depth=0)=>{if(!event||!PROJECT_EVENT_TYPES.has(event.type)||!event.payload||typeof event.payload!=='object'||Array.isArray(event.payload)||depth>2)fail('Invalid or unsupported project history operation.');if(event.type==='selection')inspectionSelectionContext(event.payload);if(event.type==='batch'){if(!Array.isArray(event.payload.actions)||!event.payload.actions.length||event.payload.actions.length>1000)fail('Invalid project transaction.');for(const action of event.payload.actions)validateOperation(action,depth+1);}};
  for(const event of events){validateOperation(event);if(typeof event.id!=='string'||!event.id||ids.has(event.id))fail('Invalid or duplicate history operation identity.');ids.add(event.id);}
  const initial=projected.initial;
  if(initial)validateProjectBundle({state:initial});
  return structuredClone(bundle);
}
export function parseImport(text, options={}){
  if(typeof text!=='string')fail('Import must be text.');
  const format=String(options.format||'').toLowerCase();
  if(!IMPORT_FORMATS.includes(format))fail('Unsupported import format.');
  const bytes=new TextEncoder().encode(text).length;
  if(bytes>(format==='project'?ARCHIVE_LIMITS.bytes:10_000_000))fail(format==='project'?'Project exceeds the 32 MB UTF8 limit.':'Import must be text smaller than 10 MB.');
  if(format==='project'){const project=JSON.parse(text);if(bytes>10_000_000&&!isLargeProjectArchive(project))fail('Legacy project exceeds the 10 MB UTF8 limit.');return {format,project:validateProjectBundle(project),warnings:[]};}
  if(format==='vcf')return parseVcfImport(text,options);
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
  if(format==='fasta'){
    const sequences=[];let current;
    lines.forEach((line,index)=>{if(!line.trim())return;if(line.startsWith('>')){const [id,...description]=line.slice(1).trim().split(/\s+/);if(!id||sequences.some(s=>s.id===id))fail('Sequence identifier is empty or duplicated.',index+1);current={id,description:description.join(' '),sequence:''};sequences.push(current);}else{if(!current)fail('FASTA requires a >identifier header.',index+1);const sequence=line.replace(/\s/g,'').toUpperCase();if(!/^[ACGTRYSWKMBDHVN]+$/.test(sequence))fail('Unsupported DNA alphabet.',index+1);current.sequence+=sequence;}});
    if(!sequences.length||sequences.some(s=>!s.sequence))fail('FASTA contains an empty sequence.');
    if(sequences.some(s=>s.sequence.length>100000))fail('Each imported working sequence is limited to 100,000 bases.');
    return {format,sequences,warnings:[],coordinateConvention:'sequence-local'};
  }
  if(!options.assembly&&!options.allowUnresolved)fail('Choose the reference assembly before importing intervals.');
  const records=[],sourceVersion=recordFingerprint(text);
  lines.forEach((line,index)=>{
    if(!line.trim()||line.startsWith('#')||/^(track|browser)\s/.test(line))return;
    const f=line.split('\t');let row;
    if(format==='bed'){
      if(f.length<3)fail('BED requires tab-separated contig, start, end.',index+1);
      if(!/^\d+$/.test(f[1])||!/^\d+$/.test(f[2]))fail('BED coordinates must be integer fields.',index+1);
      row={chrom:f[0],chromStart:Number(f[1]),chromEnd:Number(f[2]),name:f[3]||`interval-${index+1}`,score:f[4]===undefined||f[4]==='.'?null:Number(f[4]),strand:f[5]||'.',sourceFields:f};
      if(f.length>=12){row.thickStart=Number(f[6]);row.thickEnd=Number(f[7]);row.blockCount=Number(f[9]);row.blockSizes=f[10];row.blockStarts=f[11];}
    }else{
      if(f.length!==9)fail('GFF/GTF requires nine tab-separated fields.',index+1);
      if(!/^\d+$/.test(f[3])||!/^\d+$/.test(f[4]))fail('GFF/GTF coordinates must be integer fields.',index+1);
      if(!['.','0','1','2'].includes(f[7]))fail('Invalid CDS phase.',index+1);
      const attributes=Object.create(null);
      if(format==='gff3')for(const pair of f[8].split(';').filter(Boolean)){const at=pair.indexOf('=');if(at<1)fail('Malformed GFF3 attribute.',index+1);attributes[decodeURIComponent(pair.slice(0,at))]=decodeURIComponent(pair.slice(at+1));}
      else {const pattern=/([\w.-]+)\s+"([^"]*)"\s*;?/g;for(const match of f[8].matchAll(pattern))attributes[match[1]]=match[2];if(f[8].replace(pattern,'').trim())fail('Malformed GTF attribute.',index+1);}
      row={chrom:f[0],chromStart:Number(f[3])-1,chromEnd:Number(f[4]),name:attributes.Name||attributes.gene_name||attributes.ID||attributes.transcript_id||f[2],strand:f[6],score:f[5]==='.'?null:Number(f[5]),featureType:f[2],phase:f[7]==='.'?null:Number(f[7]),attributes,sourceFields:f,
        parentIds:format==='gff3'?(f[8].split(';').find(pair=>pair.startsWith('Parent='))?.slice(7).split(',').map(decodeURIComponent)||[]):[],
        attributeTags:format==='gtf'?[...f[8].matchAll(/\btag\s+"([^"]*)"/g)].map(match=>match[1]):[]};
    }
    if(!['+','-','.','?'].includes(row.strand))fail('Invalid strand.',index+1);
    if(!row.chrom||/\s/.test(row.chrom))fail('Invalid contig identifier.',index+1);
    if(row.score!==null&&!Number.isFinite(row.score))fail('Invalid numeric score.',index+1);
    bounds(row.chrom,row.chromStart,row.chromEnd,options,index+1,format==='bed');
    if(row.blockCount!==undefined){
      const starts=row.blockStarts.split(',').filter(Boolean).map(Number),sizes=row.blockSizes.split(',').filter(Boolean).map(Number);
      if(!Number.isSafeInteger(row.blockCount)||row.blockCount<1||starts.length!==row.blockCount||sizes.length!==row.blockCount||starts.some((start,i)=>!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(sizes[i])||sizes[i]<1||start+sizes[i]>row.chromEnd-row.chromStart))fail('Invalid BED blocks.',index+1);
      if(!Number.isSafeInteger(row.thickStart)||!Number.isSafeInteger(row.thickEnd)||row.thickStart<row.chromStart||row.thickEnd<row.thickStart||row.thickEnd>row.chromEnd)fail('Invalid BED coding bounds.',index+1);
    }
    const record=normalizeEvidence(row,{assembly:options.assembly,chrom:row.chrom,track:options.name||`import-${format}`,source:'User import',sourceVersion,family:'interval'},records.length);
    records.push(record);
  });
  if(!records.length)fail('No supported intervals found.');
  const transcriptModels=assembleImportedTranscripts(records,{format,assembly:options.assembly,sourceVersion});
  return {format,records:[...records,...importedTranscriptFeatures(transcriptModels)],transcriptModels,assembly:options.assembly,coordinateConvention:'0-based-half-open',sourceConvention:format==='bed'?'0-based-half-open':'1-based-inclusive',warnings:format==='bed'?[]:['Original feature rows and assembled transcript models are retained; missing/contradictory phase or hierarchy remains explicit.',...transcriptModels.filter(model=>model.status==='unresolved'||model.status==='partial').map(model=>`${model.id}: ${model.status}; ${model.diagnostics.join(' ')||'Partial CDS annotation.'}`)]};
}
export function exportFasta(sequence,id='working-sequence'){
  if(!/^[ACGTRYSWKMBDHVN]*$/i.test(sequence))fail('Invalid DNA sequence.');
  return `>${String(id).replace(/[\r\n]/g,' ')}\n${sequence.toUpperCase().match(/.{1,80}/g)?.join('\n')||''}\n`;
}
export function exportBed(records){return records.map(record=>{const a=record.anchor||record;const chrom=a.contig||record.chrom,start=a.start0??record.start,end=a.end0??record.end;if(!chrom)fail('BED export requires a contig.');bounds(chrom,start,end,{},0,true);return [chrom,start,end,String(record.label||record.name||record.id||'.').replace(/[\t\r\n]/g,' '),0,a.strand||'.'].join('\t');}).join('\n')+'\n';}
