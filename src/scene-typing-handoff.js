import {resolveNativeSelectionTarget} from './workspace-selection-focus.js';
import {featureWorkingRange} from '../shared/feature-working-range.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';

export function sceneTypingTarget({work,userId,selected,range,strand}){
 if(!selected)return null;
 if(!automaticGateCurrent(selected[AUTOMATIC_PRESENTATION_GATE]))return null;
 if(selected.localAnalysis===true){const source=selected.provenance?.source;if(!source||source.domain!=='project'||source.genome!==work.state.genome||source.chrom!==work.state.chrom||source.start!==work.state.start||source.sequence!==work.state.sequence||source.revision!==(work.state.sequenceRevision?.id??'initial')||(source.sourceVersion??null)!==declaredSourceVersion(work.state))return null;}
 const native=selected.kind==='Selection';
 const target=native?resolveNativeSelectionTarget({selected,range,work,userId,strand}):featureWorkingRange(selected,{workspaceId:work.id,state:work.state});
 if(!target||!Number.isSafeInteger(target.start)||!Number.isSafeInteger(target.end)||target.start<0||target.end<target.start||target.end>work.state.sequence.length)return null;
 return {...target};
}
export function sceneOwnsTypingEvent(event){
 const target=event.target;
 return !event.defaultPrevented&&!event.isComposing&&!event.nativeEvent?.isComposing&&event.keyCode!==229&&event.nativeEvent?.keyCode!==229&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&/^[ACGTRYSWKMBDHVN]$/i.test(event.key)&&
  (target===event.currentTarget||target?.tagName==='CANVAS'&&event.currentTarget?.contains(target));
}

/** One transient handoff, never a second DNA writer. The editor's existing
 * preview/recovery/commit path must own the text before this settles. */
export function createSceneTypingHandoff(publish){
 let current=null,requests=[],capacity=null;
 const retained=()=>requests.filter(request=>request.status==='refused').map(({id,userId,workspaceId,genome,chrom,text,reason})=>({id,userId,workspaceId,genome,chrom,text,reason}));
 const show=()=>publish(current?{...current,retained:retained(),capacity}:capacity?{status:'capacity',retained:retained(),capacity}:null);
 const refuse=(request,reason)=>{if(request&&['pending','claimed'].includes(request.status)){request.status='refused';request.reason=reason;show();}};
 const sameContext=(request,{work,userId,range,strand,surface})=>request.workspaceId===work.id&&request.userId===userId&&request.genome===work.state.genome&&request.chrom===work.state.chrom&&request.start===work.state.start&&request.revision===work.state.sequenceRevision?.id&&request.sourceVersion===declaredSourceVersion(work.state)&&request.sequence===work.state.sequence&&request.range.start===range.start&&request.range.end===range.end&&request.strand===strand&&request.surface===surface;
 return {
  offer(event,{work,userId,range,strand,surface,isCurrent}){
   if(!sceneOwnsTypingEvent(event)||!isCurrent())return false;
   requests=requests.filter(request=>['pending','claimed','refused'].includes(request.status));
   const append=current?.status==='pending'&&current.isCurrent()&&sameContext(current,{work,userId,range,strand,surface});
   if((!append&&requests.length>=128)||requests.reduce((sum,request)=>sum+request.text.length,0)>=8192){capacity={userId,workspaceId:work.id,reason:'Scene typing was not accepted: the transient retained-text limit is full (128 requests / 8,192 characters). Copy and deliberately discard retained text before trying again.'};show();return false;}
   capacity=null;event.preventDefault();event.stopPropagation();
   if(append){
    current.text+=event.key.toUpperCase();
    show();
    return true;
   }
   if(current?.status==='pending')refuse(current,'Scene typing is retained because a different actor, source or selection now owns the editor.');
   const request={id:crypto.randomUUID(),workspaceId:work.id,userId,genome:work.state.genome,chrom:work.state.chrom,start:work.state.start,revision:work.state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(work.state),sequence:work.state.sequence,range:{...range},strand,surface,text:event.key.toUpperCase(),status:'pending',isCurrent};
   request.claim=context=>{
    if(current!==request||request.status!=='pending')return null;
    const valid=request.isCurrent()&&['workspaceId','userId','genome','chrom','start','revision','sourceVersion','sequence','strand','surface'].every(key=>context[key]===request[key])&&context.range?.start===request.range.start&&context.range?.end===request.range.end;
    if(!valid){refuse(request,'Scene typing is retained because its original target changed before the editor could receive it.');return null;}
    request.status='claimed';return {text:request.text,range:{...request.range}};
   };
   request.finish=(outcome,reason)=>{if(current!==request||request.status!=='claimed')return;if(!['queued','retained','preview'].includes(outcome)){refuse(request,reason||'Scene typing is retained; the editor could not safely accept it.');return;}request.status=outcome;show();};
   request.refuse=reason=>{if(request.status==='pending')refuse(request,reason);};
   current=request;requests.push(request);show();return true;
  },
  reconcile(){for(const request of requests)if(request.status==='pending'&&!request.isCurrent())refuse(request,'Scene typing is retained because workspace, source, selection or permission changed.');},
  discard(id,userId){const request=requests.find(item=>item.id===id);if(request&&request.userId===userId&&request.status!=='claimed'){requests=requests.filter(item=>item!==request);if(current===request)current=requests.at(-1)??null;capacity=null;show();}},
 };
}
