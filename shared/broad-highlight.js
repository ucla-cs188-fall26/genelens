import {createAnchor,createReferenceAnchor,sequenceRevision} from './coordinate-model.js';
import {annotationProjectPieces} from './annotation-projection.js';
import {declaredSourceVersion} from './local-layer-state.js';

/** Rod coordinates are local for custom constructs, immutable reference otherwise. */
export function broadHighlightContext(state,chrom,size,workspaceId){
 if(!state||!workspaceId||!Number.isSafeInteger(size)||size<=0)return null;
 const project=state.genome==='custom';
 if(project&&(chrom!==state.chrom||size!==state.sequence.length))return null;
 return {workspaceId,domain:project?'project':'reference',genome:state.genome,chrom,size,...(project?{start:state.start,sequenceRevision:sequenceRevision(state).id,sourceVersion:JSON.stringify(declaredSourceVersion(state))}:{})};
}
export function workingHighlightContext(state,workspaceId){
 if(!state||!workspaceId||!state.sequence?.length)return null;
 return {workspaceId,domain:'project',scope:'working',genome:state.genome,chrom:state.chrom,size:state.sequence.length,start:state.start,sequenceRevision:sequenceRevision(state).id,sourceVersion:JSON.stringify(declaredSourceVersion(state))};
}
/** A working-copy offset may escape to reference only with proven affine placement. */
export function sequenceHighlightContext(state,size,workspaceId,startsInReference){
 const context=broadHighlightContext(state,state.chrom,size,workspaceId);
 if(!context||context.domain==='project'||startsInReference)return context;
 const revision=sequenceRevision(state),reference=revision.reference;
 if(reference?.domain!=='reference'||reference.assembly!==state.genome||reference.contig!==state.chrom)return null;
 let position=0;
 for(const segment of revision.segments){
  if(segment.orientation==='-'||segment.referenceStart!==state.start+position)return null;
  position+=segment.length;
 }
 return position===state.sequence.length?context:null;
}
export function prepareBroadHighlight(target,state,workspaceId,{color,strand='+'}={}){
 const source=target?.context;
 if(!source||source.workspaceId!==workspaceId||source.genome!==state?.genome)throw new Error('The highlight source changed. Draw the region again.');
 if(!Number.isSafeInteger(target.start)||!Number.isSafeInteger(target.end)||target.end<=target.start)throw new Error('Choose a nonempty base interval.');
 let anchor;
 if(source.domain==='project'){
  const current=source.scope==='working'?workingHighlightContext(state,workspaceId):broadHighlightContext(state,state.chrom,state.sequence.length,workspaceId);
  if(!current||JSON.stringify(current)!==JSON.stringify(source))throw new Error('The working construct changed. Draw the region again.');
  const start=Math.max(0,target.start),end=Math.min(state.sequence.length,target.end);
  if(end<=start)throw new Error('The highlight is outside the working construct.');
  anchor=createAnchor(state,{domain:'project',kind:'interval',start,end,strand});
 }else if(source.domain==='reference'){
  anchor=createReferenceAnchor({domain:'reference',kind:'interval',assembly:source.genome,contig:source.chrom,start:Math.max(0,target.start),end:Math.min(source.size,target.end),strand});
 }else throw new Error('Unknown highlight coordinate domain.');
 return {kind:'highlight',label:'Highlight',color,strand,anchor};
}

/** Shared anchored intersections; never fill replacement gaps or fake origins. */
export function broadHighlightMarks(state,chrom,size){
 if(!state||!Number.isFinite(size)||size<=0)return [];
 const project=state.genome==='custom',clip=(annotation,start,end)=>{
  const left=Math.max(0,start),right=Math.min(size,end);
  return right>left?[{annotation,start:left,end:right,absoluteStart:(project?state.start:0)+left,absoluteEnd:(project?state.start:0)+right}]:[];
 };
 return (state.annotations||[]).filter(a=>(!a.kind||a.kind==='highlight')&&!a.hidden&&a.status!=='resolved').flatMap(annotation=>{
  if(annotation.anchor?.domain==='reference')return !project&&annotation.anchor.assembly===state.genome&&annotation.anchor.contig===chrom?clip(annotation,annotation.anchor.start,annotation.anchor.end):[];
  if(state.chrom!==chrom)return [];
  return annotationProjectPieces(annotation,state).flatMap(piece=>{
   if(project)return clip(annotation,piece.projectStart,piece.projectStart+piece.length);
   // BED/inspector do not assert a reference placement for inserted or reversed
   // source pieces; chromosome marks must not invent one either.
   return Number.isSafeInteger(piece.referenceStart)&&piece.referenceStart>=0&&piece.orientation!=='-'?clip(annotation,piece.referenceStart,piece.referenceStart+piece.length):[];
  });
 });
}
