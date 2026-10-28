import {useGenomicSelectionGesture} from '../../src/use-genomic-selection-gesture.js';
import {createWorkspaceAnnotationCommands} from '../../src/workspace-annotation-commands.js';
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
export async function mountedAdvancedEditReview(run,{pair='both',strand='+',replacementDNA='TT',hostFactory,strict=false,ownedCoordinates=false,coordinateConvention='internal',graphicalSelection=false,withTracks=false,withTrackNavigation=false,sequence='AACCGGTTAACC'}={}){
 const initial=initialState(),load={id:'load',userId:'actor',type:'load',revision:1,payload:{genome:'custom',chrom:'local',source:'SIMULATED',start:1000,sequence}},owner={};
 const f={workRef:{current:{id:'A',owner:'actor',roles:{actor:'owner'},initial,state:applyAction(initial,load),events:[load],revision:1}},intent:createSelectionIntent(),selectionScope:{},uiCurrent:owner,editable:true,issued:[],feedback:[],drafts:[],failures:[],fieldEvents:[],closed:0,selectionEvents:[],waitForIssue:null};
 f.canonical=event=>{const current=f.workRef.current,next={...event,revision:current.revision+1};f.workRef.current={...current,state:applyAction(current.state,next),events:[...current.events,next],revision:next.revision};return next;};
 const props={layout:'studio',shownPanel:'edit',range:{start:2,end:5},replacementDNA,strand,annotationLabel:'',color:'#123456',annotations:[],mutationDisabled:false,pair,uiOwner:owner};
 function useProps(value){
  const [fields,setFields]=useState(()=>({range:value.range,replacementDNA:value.replacementDNA})),[,force]=useState(0),[open,writeOpen]=useState(true),session=useMemo(()=>({}),[]);
  const [convention,setConvention]=useState(coordinateConvention);
  const setRange=useMemo(()=>f.intent.wrap(next=>setFields(previous=>({...previous,range:typeof next==='function'?next(previous.range):next}))),[]),setReplacement=useMemo(()=>(ownedCoordinates?f.intent.wrapForm:f.intent.wrap)(next=>setFields(previous=>({...previous,replacementDNA:next}))),[]);
  const commands=createWorkspaceDraftCommands({state:f.workRef.current.state,work:f.workRef.current,user:{id:'actor'},workRef:f.workRef,range:fields.range,editSequence:fields.replacementDNA,strand:value.strand,selectionIntent:f.intent,exactSelectionScope:f.selectionScope,recoveryRetry:{current:null},readEditEvidence:identity=>f.editable&&identity.workspaceId==='A'&&identity.userId==='actor'?f.workRef.current:null,onEditFeedback:descriptor=>f.feedback.push(descriptor),onEditorDraft:draft=>f.drafts.push(draft),setNotice:()=>{},fail:reason=>f.failures.push(reason),action:async(type,payload,historical,navigation,id)=>{f.issued.push({type,payload,id});if(f.waitForIssue)await f.waitForIssue;const event=f.canonical({id,userId:'actor',type,payload});force(version=>version+1);return event;}});
  // Opt-in new cohort only. Existing controls preserve their original adapter.
  let coordinateDraft,selectionSourceScope;
  if(ownedCoordinates){
   const opening=useAdvancedEditScope({owner:value.uiOwner,work:f.workRef.current,actorId:'actor',authSession:session,generation:1,historyIndex:null,selectionIntent:f.intent,open,writeOpen,readCurrent:()=>{f.onCoordinateRead?.();return {work:f.workRef.current,actorId:'actor',authSession:session,generation:1,historyIndex:null,verified:true,canRead:f.uiCurrent===value.uiOwner};}});
   selectionSourceScope=opening.sourceScope;
   coordinateDraft=useAdvancedCoordinateDraft({convention,workspaceId:'coordinate-leaf',sourceKey:'load',sourceIdentity:opening.sourceIdentity,actorId:'actor',range:fields.range,length:f.workRef.current.state.sequence.length,selectionIntent:f.intent,scope:opening.scope,sourceScope:opening.sourceScope,onCommitRange:next=>setFields(previous=>({...previous,range:next}))});
  }

  let graphical;
  if(graphicalSelection){
   const selectedWriter=useMemo(()=>f.intent.wrapWithReceipt(next=>{f.selected=typeof next==='function'?next(f.selected):next;}),[]),gestureOwner=useMemo(()=>({}),[selectionSourceScope?.owner,value.strand]),noop=()=>{};
   const annotationCommands=createWorkspaceAnnotationCommands({historyIndex:null,state:f.workRef.current.state,work:f.workRef.current,user:{id:'actor'},activeStrand:value.strand,interactionMode:'highlight',range:fields.range,annotation:'',annotationFormIntent:{current:0},shownView:{center:1006,span:12},socket:{current:null},workRef:f.workRef,statusIdentity:{current:{userId:'actor'}},committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration:{current:1},selectionIntent:f.intent,exactSelectionScope:f.selectionScope,captureModalSession:()=>session,isCurrentModalSession:ticket=>ticket===session,action:async(type,payload,b,c,id)=>{f.selectionEvents.push({type,payload,id});const event=f.canonical({id,userId:'actor',type,payload});force(version=>version+1);return event;},setRange,setSelected:selectedWriter,setEditSequence:noop,setPropertiesOpen:noop,setNoteEditor:noop,setNotice:reason=>f.failures.push(reason),setNumericPinBoundary:noop,setInteractionMode:noop,setContextMenu:noop,setLensOpen:noop,setFocusToken:noop,setAnnotation:noop,isCurrentInteraction:()=>f.uiCurrent===value.uiOwner});
   graphical=useGenomicSelectionGesture({owner:gestureOwner,isCurrent:()=>selectionSourceScope?.isCurrent(selectionSourceScope.owner)===true&&f.uiCurrent===value.uiOwner,selectionIntent:f.intent,selectedWriter,range:fields.range,state:f.workRef.current.state,scope:f.selectionScope,readOnly:!f.editable,onRange:annotationCommands.selectRange,onIntervals:annotationCommands.selectGraphicalIntervals,onUnavailable:reason=>f.failures.push(reason)});
   f.panTrack=next=>{f.trackViewOverride=next;force(version=>version+1);};f.graphical=graphical;f.selectPreview=next=>annotationCommands.selectRange(next,true,{selectOnly:true});f.trackProps={workspaceId:'A',userId:'actor',state:f.workRef.current.state,data:f.trackDataOverride??{...f.workRef.current.state,tracks:[]},view:f.trackViewOverride??{center:1006,span:12},onNavigateView:withTrackNavigation?f.panTrack:undefined,onSelect:annotationCommands.selectFeature,onHover:noop,onRange:annotationCommands.selectRange,selectedRange:fields.range,peers:[],graphicalSelection:graphical};
  }
  useLayoutEffect(()=>{f.fields=fields;f.commands=commands;f.setRange=setRange;f.setReplacement=setReplacement;});
  return {...value,...fields,graphicalSelection:graphical,selectionSourceScope,onSelectRange:f.selectPreview,coordinateDraft,onCoordinateConventionChange:next=>{if(!coordinateDraft.dirty&&coordinateDraft.reviewScope.isCurrent(coordinateDraft.reviewScope.owner))setConvention(next);},sequence:f.workRef.current.state.sequence,start:f.workRef.current.state.start,onClose:()=>f.closed++,onApplyEdit:commands.applyEdit,onPrepareEdit:['both','prepare-only'].includes(value.pair)?commands.prepareAdvancedEdit:undefined,onConfirmEdit:['both','confirm-only'].includes(value.pair)?commands.applyPreparedEdit:undefined,reviewScope:coordinateDraft?.reviewScope??(value.pair==='legacy'?undefined:{owner:value.uiOwner,isCurrent:candidate=>{f.onReadCurrent?.();return candidate===f.uiCurrent;}}),onStartChange:event=>{f.fieldEvents.push({field:'start',event});setRange(previous=>({...previous,start:Number(event.target.value)}));},onEndChange:event=>{f.fieldEvents.push({field:'end',event});setRange(previous=>({...previous,end:Number(event.target.value)}));},onReplacementChange:event=>{f.fieldEvents.push({field:'replacement',event});setReplacement(event.target.value.toUpperCase());}};
 }
 return mountedChrome('AdvancedRangeEditor',props,context=>run({...context,f}),{useProps,...(withTracks?{components:['SequenceTracks'],wrap:(Component,value,env)=>React.createElement(React.Fragment,null,React.createElement(Component,value),React.createElement(env.components.SequenceTracks,f.trackProps))}:{}),...(hostFactory?{hostFactory}:{}),...(strict?{wrap:(Component,value)=>React.createElement(React.StrictMode,null,React.createElement(Component,value))}:{})});
}
