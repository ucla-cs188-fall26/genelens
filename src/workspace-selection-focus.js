import {createAnchor} from '../shared/coordinate-model.js';
import {resolveWorkingTarget} from '../shared/working-target.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {replay} from '../shared/model.js';

export const nativeSelectionSource=(work,userId)=>JSON.stringify([work.id,userId,work.state.genome,work.state.chrom,work.state.start,work.state.sequenceRevision?.id??'initial',declaredSourceVersion(work.state),work.revision,work.events?.[work.revision-1]?.id??null]);

export function resolveNativeSelectionTarget({selected,range,work,userId,strand}){
 let target;
 if(selected.domain!==undefined&&selected.domain!=='project'||selected.anchor?.domain==='reference'||selected.genome!==undefined&&selected.genome!==work.state.genome||selected.chrom!==undefined&&selected.chrom!==work.state.chrom)return null;
   try{
    if(selected.selectionSource===nativeSelectionSource(work,userId)){
     if(selected.start!==work.state.start+range.start||selected.end!==work.state.start+range.end)throw Error();
     target=createAnchor(work.state,{...range,kind:range.start===range.end?'boundary':'interval',boundary:range.start,strand});
    }else{
     const source=JSON.parse(selected.selectionSource),revision=source?.[7],head=source?.[8];
     if(!Array.isArray(source)||source.length!==9||source[0]!==work.id||source[1]!==userId||!Number.isInteger(revision)||revision<0||revision>=work.revision||!Array.isArray(work.events)||(work.events[revision-1]?.id??null)!==head)throw Error();
     const unchanged=JSON.stringify(source.slice(0,7))===JSON.stringify(JSON.parse(nativeSelectionSource(work,userId)).slice(0,7))&&!work.events.slice(revision).some(event=>['edit','batch','load','restore'].includes(event.type));
     if(unchanged){
      if(selected.start!==work.state.start+range.start||selected.end!==work.state.start+range.end)throw Error();
      target=createAnchor(work.state,{...range,kind:range.start===range.end?'boundary':'interval',boundary:range.start,strand});
     }else{
      if(!work.initial)throw Error();
      const original=replay(work.initial,work.events,revision),originWork={...work,state:original,revision,events:work.events.slice(0,revision)};
      if(selected.selectionSource!==nativeSelectionSource(originWork,userId))throw Error();
      const start=selected.start-original.start,end=selected.end-original.start,selection=createAnchor(original,{start,end,kind:start===end?'boundary':'interval',boundary:start,strand});
      const mapped=resolveWorkingTarget({status:'available',workspaceId:work.id,userId:userId,revision,lastEventId:head,sequenceRevision:source[5],strand,selection},work,userId);
      if(mapped.status!=='available'||mapped.range.start!==range.start||mapped.range.end!==range.end)throw Error();
      target=mapped.selection;strand=target.strand;
     }
    }
   }catch{return null;}
 return target;
}

/** Explicit keyboard framing shares record authority; an old edit range is not
 * a fallback source for a newly inspected record. No selection is changed. */
export function createSelectionFocusCommand({selected,range,work,user,displayState,workingStrand,workingTargets,readSceneCardContext,evidenceRecordCommands,automaticResultCommands,focusSceneRecord,frameWorkingDNA,fail}){
 return function frameSelection(){
  const context=readSceneCardContext();if(!context||context.historyIndex!==null)return;
  if(!selected)return fail('Select a target before framing it.');
  if(selected.inspectionTarget)return focusSceneRecord(selected,{resolveSaved:true});
  if(selected.localAnalysis===true)return automaticResultCommands.focus(selected,{owner:work.id});
  if(selected.kind!=='Selection'||selected.anchor?.domain==='reference'||selected.domain==='reference')return evidenceRecordCommands.focus(selected);
  if(selected.domain!==undefined&&selected.domain!=='project'||selected.genome!==undefined&&selected.genome!==work.state.genome||selected.chrom!==undefined&&selected.chrom!==work.state.chrom)return fail('The selected target has no verified working-DNA source.');
  let target,strand=workingStrand;
  if(displayState.browsingReference){
   const captured=workingTargets.current.get(work.id),resolved=resolveWorkingTarget(captured,work,user.id),prior=captured?.selected,mapped=resolved.selected;
   const sameEndpoints=record=>record?.start===selected.start&&record?.end===selected.end;
   if(resolved.status!=='available'||prior?.kind!=='Selection'||typeof prior.selectionSource!=='string'||prior.selectionSource!==selected.selectionSource||!sameEndpoints(prior)&&!sameEndpoints(mapped))return fail('The selected target has no verified working-DNA source. Select it again before framing.');
   target=resolved.selection;strand=target.strand;
  }else{
   target=resolveNativeSelectionTarget({selected,range,work,userId:user.id,strand});
   if(!target)return fail('The selected target no longer matches a verified working-DNA range. Select it again before framing.');
   strand=target.strand;
  }
  // The committed App reader fences source/owner/generation/history lifetime;
  // frameWorkingDNA independently checks current navigation authority. Preserve
  // a native boundary's zero extent rather than inventing a one-base record.
  if(!readSceneCardContext())return;
  return frameWorkingDNA({center:work.state.start+(target.start+target.end)/2,span:Math.max(36,(target.end-target.start)*1.4),strand,sceneLevel:'sequence',geneView:false,camera:null},{restoreTarget:false});
 };
}
