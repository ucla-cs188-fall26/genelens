import {broadHighlightContext,workingHighlightContext} from './broad-highlight.js';
import {sequenceRevision,projectReferenceInterval} from './coordinate-model.js';
export {workingHighlightContext};
export const HIGHLIGHT_NAVIGATION_CONFIRMATION_MS=20000;
export function highlightInterval(snapshot){return snapshot.frozenTarget||{context:snapshot.context,start:Math.min(snapshot.anchor,snapshot.focus),end:Math.max(snapshot.anchor,snapshot.focus)+1};}
export function highlightOwnerStatus(snapshot,owner){
 if(!owner||owner.workspaceId!==snapshot.workspaceId||owner.userId!==snapshot.userId)return {status:'invalid',reason:'Workspace or account changed. Highlight not saved.'};
 if(!owner.isLive||!owner.canEdit)return {status:'invalid',reason:'This context is read-only. Highlight not saved.'};
 const source=snapshot.context,current=owner.state;
 if(!source||current?.genome!==source.genome)return {status:'invalid',reason:'The biological source changed. Highlight not saved.'};
 if(source.domain==='project'){
  const context=source.scope==='working'?workingHighlightContext(current,owner.workspaceId):broadHighlightContext(current,current.chrom,current.sequence.length,owner.workspaceId);
  if(JSON.stringify(context)!==JSON.stringify(source))return {status:'invalid',reason:'The working sequence changed. Highlight not saved.'};
 }
 const navigation=owner.navigation;
 if(owner.generation!==snapshot.generation)return {status:'invalid',reason:'A newer navigation owns the view. Highlight not saved.'};
 if(snapshot.navigationUnconfirmed)return {status:'failed',reason:'Navigation remains unconfirmed; highlight not saved. Cancel and restart.'};
 if(navigation){
  if(source.domain!=='reference'||navigation.genome!==source.genome||navigation.chrom!==source.chrom)return {status:'invalid',reason:'Navigation changed to another source. Highlight not saved.'};
  return {status:'waiting',reason:`Waiting for ${source.chrom} navigation — highlight not saved.`};
 }
 if(snapshot.navigationError)return {status:'failed',reason:`Navigation failed: ${snapshot.navigationError}. Highlight not saved.`};
 if(snapshot.navigationPending)return {status:'waiting',reason:`Waiting for ${source.chrom} navigation — highlight not saved.`};
 return {status:'ready',reason:'Unsaved highlight — review and Save highlight.'};
}
/** Project bases keep stable local ownership; reference picks never fill gaps. */
export function highlightFocusFromReference(snapshot,coordinate,state){
 if(snapshot.context.domain==='reference')return Math.max(0,Math.min(snapshot.context.size-1,Math.floor(coordinate)));
 const pieces=projectReferenceInterval(sequenceRevision(state),Math.floor(coordinate),Math.floor(coordinate)+1);
 return pieces.length===1&&pieces[0].end-pieces[0].start===1?pieces[0].start:null;
}
export function highlightReferenceCoordinate(state,index){
 let position=0;for(const segment of sequenceRevision(state).segments){if(index>=position&&index<position+segment.length)return Number.isSafeInteger(segment.referenceStart)&&segment.orientation!=='-'?segment.referenceStart+index-position:null;position+=segment.length;}return null;
}
