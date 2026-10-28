import React,{useState,useMemo,useLayoutEffect} from 'react';
import {initialState,applyAction} from '../../shared/model.js';
import {createSelectionIntent} from '../../shared/selection-intent.js';
import {createWorkspaceDraftCommands} from '../../src/workspace-editor-controller.js';
import {mountedChrome} from './mounted-workspace-chrome.js';
import {useAdvancedCoordinateDraft} from '../../src/use-advanced-coordinate-draft.js';
import {useAdvancedEditScope} from '../../src/use-advanced-edit-scope.js';

/** Actual parent field hooks/shared intent + real editor/producer/model.
 * UI ownership, permission reader and transport are controlled boundaries;
 * this is not the actual App auth/surface bridge or browser proof. */
export async function mountedAdvancedEditReview(run,{pair='both',strand='+',replacementDNA='TT',hostFactory,strict=false,ownedCoordinates=false,coordinateConvention='internal'}={}){
 const initial=initialState(),load={id:'load',userId:'actor',type:'load',revision:1,payload:{genome:'custom',chrom:'local',source:'SIMULATED',start:1000,sequence:'AACCGGTTAACC'}},owner={};
 const f={workRef:{current:{id:'A',owner:'actor',roles:{actor:'owner'},initial,state:applyAction(initial,load),events:[load],revision:1}},intent:createSelectionIntent(),selectionScope:{},uiCurrent:owner,editable:true,issued:[],feedback:[],drafts:[],failures:[],fieldEvents:[],closed:0,waitForIssue:null};
 f.canonical=event=>{const current=f.workRef.current,next={...event,revision:current.revision+1};f.workRef.current={...current,state:applyAction(current.state,next),events:[...current.events,next],revision:next.revision};return next;};
 const props={layout:'studio',shownPanel:'edit',range:{start:2,end:5},replacementDNA,strand,annotationLabel:'',color:'#123456',annotations:[],mutationDisabled:false,pair,uiOwner:owner};
 function useProps(value){
  const [fields,setFields]=useState(()=>({range:value.range,replacementDNA:value.replacementDNA})),[,force]=useState(0),[open,writeOpen]=useState(true),session=useMemo(()=>({}),[]);
  const [convention,setConvention]=useState(coordinateConvention);
  const setRange=useMemo(()=>f.intent.wrap(next=>setFields(previous=>({...previous,range:typeof next==='function'?next(previous.range):next}))),[]),setReplacement=useMemo(()=>(ownedCoordinates?f.intent.wrapForm:f.intent.wrap)(next=>setFields(previous=>({...previous,replacementDNA:next}))),[]);
  const commands=createWorkspaceDraftCommands({state:f.workRef.current.state,work:f.workRef.current,user:{id:'actor'},workRef:f.workRef,range:fields.range,editSequence:fields.replacementDNA,strand:value.strand,selectionIntent:f.intent,exactSelectionScope:f.selectionScope,recoveryRetry:{current:null},readEditEvidence:identity=>f.editable&&identity.workspaceId==='A'&&identity.userId==='actor'?f.workRef.current:null,onEditFeedback:descriptor=>f.feedback.push(descriptor),onEditorDraft:draft=>f.drafts.push(draft),setNotice:()=>{},fail:reason=>f.failures.push(reason),action:async(type,payload,historical,navigation,id)=>{f.issued.push({type,payload,id});if(f.waitForIssue)await f.waitForIssue;const event=f.canonical({id,userId:'actor',type,payload});force(version=>version+1);return event;}});
  // Opt-in new cohort only. Existing controls preserve their original adapter.
  let coordinateDraft;
  if(ownedCoordinates){
   const opening=useAdvancedEditScope({owner:value.uiOwner,work:f.workRef.current,actorId:'actor',authSession:session,generation:1,historyIndex:null,selectionIntent:f.intent,open,writeOpen,readCurrent:()=>{f.onCoordinateRead?.();return {work:f.workRef.current,actorId:'actor',authSession:session,generation:1,historyIndex:null,verified:true,canRead:f.uiCurrent===value.uiOwner};}});
   coordinateDraft=useAdvancedCoordinateDraft({convention,workspaceId:'coordinate-leaf',sourceKey:'load',sourceIdentity:opening.sourceIdentity,actorId:'actor',range:fields.range,length:f.workRef.current.state.sequence.length,selectionIntent:f.intent,scope:opening.scope,sourceScope:opening.sourceScope,onCommitRange:next=>setFields(previous=>({...previous,range:next}))});
  }
  useLayoutEffect(()=>{f.fields=fields;f.commands=commands;f.setRange=setRange;f.setReplacement=setReplacement;});
  return {...value,...fields,coordinateDraft,onCoordinateConventionChange:next=>{if(!coordinateDraft.dirty&&coordinateDraft.reviewScope.isCurrent(coordinateDraft.reviewScope.owner))setConvention(next);},sequence:f.workRef.current.state.sequence,start:f.workRef.current.state.start,onClose:()=>f.closed++,onApplyEdit:commands.applyEdit,onPrepareEdit:['both','prepare-only'].includes(value.pair)?commands.prepareAdvancedEdit:undefined,onConfirmEdit:['both','confirm-only'].includes(value.pair)?commands.applyPreparedEdit:undefined,reviewScope:coordinateDraft?.reviewScope??(value.pair==='legacy'?undefined:{owner:value.uiOwner,isCurrent:candidate=>{f.onReadCurrent?.();return candidate===f.uiCurrent;}}),onStartChange:event=>{f.fieldEvents.push({field:'start',event});setRange(previous=>({...previous,start:Number(event.target.value)}));},onEndChange:event=>{f.fieldEvents.push({field:'end',event});setRange(previous=>({...previous,end:Number(event.target.value)}));},onReplacementChange:event=>{f.fieldEvents.push({field:'replacement',event});setReplacement(event.target.value.toUpperCase());}};
 }
 return mountedChrome('AdvancedRangeEditor',props,context=>run({...context,f}),{useProps,...(hostFactory?{hostFactory}:{}),...(strict?{wrap:(Component,value)=>React.createElement(React.StrictMode,null,React.createElement(Component,value))}:{})});
}
