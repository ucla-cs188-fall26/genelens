import {sequenceRevision} from './coordinate-model.js';
import {annotationProjectPieces} from './annotation-projection.js';
function* bedEntries(state){
 for(const [index,annotation] of (state.annotations||[]).entries()){
  if(annotation.end<=annotation.start){yield {index,annotation,reason:'Zero-length or reversed interval; BED requires a nonempty interval.'};continue;}
  if(annotation.anchor?.domain==='reference'){yield {index,annotation};continue;}
  const pieces=annotationProjectPieces(annotation,state);
  yield {index,annotation,pieces,...(!pieces.length?{reason:'No surviving project interval maps to this annotation anchor.'}:{})};
 }
}
// Review the exact same occurrence decisions as the original BED producer.
// Original annotation objects remain available through the workspace archive.
export function reviewAnnotationBed(state){
 const omissions=[];let total=0;
 for(const entry of bedEntries(state)){total++;if(entry.reason)omissions.push({index:entry.index,annotation:entry.annotation,reason:entry.reason});}
 return {total,omissions};
}
/** BED reference rows require complete reference mapping; otherwise identify a project contig. */
export function exportAnnotationBed(state,projectId='working-copy'){
  const revision=sequenceRevision(state),projectContig=`project-${String(projectId).replace(/[^\w.-]/g,'_')}`;
  const lines=[`# BioLens annotations; coordinates=0-based-half-open; referenceAssembly=${state.genome}`,
    `# ${projectContig} is the project sequence at revision ${revision.id}; its coordinates are local, not reference assembly positions.`];
  const safe=value=>String(value).replace(/[\t\r\n]/g,' ');
  for(const {annotation,pieces,reason} of bedEntries(state)){
    if(reason)continue;
    if(annotation.anchor?.domain==='reference'){
      const anchor=annotation.anchor;
      lines.push(`# referenceAssembly=${safe(anchor.assembly)}`);
      lines.push([anchor.contig,anchor.start,anchor.end,safe(annotation.label||annotation.id||'annotation'),0,anchor.strand||'+'].join('\t'));
      continue;
    }
    const mapped=state.genome!=='custom'&&pieces.length&&pieces.every(piece=>Number.isSafeInteger(piece.referenceStart)&&piece.referenceStart>=0&&piece.orientation!== '-');
    const ranges=pieces.map(piece=>({start:mapped?piece.referenceStart:piece.projectStart,end:(mapped?piece.referenceStart:piece.projectStart)+piece.length}));
    // Adjacent source pieces can be one BED interval; deletion gaps remain explicit.
    const joined=[];for(const range of ranges){const last=joined.at(-1);if(last&&last.end===range.start)last.end=range.end;else joined.push({...range});}
    joined.forEach((range,index)=>lines.push([mapped?(revision.reference?.contig||state.chrom):projectContig,range.start,range.end,
      safe((annotation.label||annotation.id||'annotation')+(joined.length>1?` part ${index+1}/${joined.length}`:'')),0,annotation.anchor?.strand||'+'].join('\t')));
  }
  return lines.join('\n')+'\n';
}
