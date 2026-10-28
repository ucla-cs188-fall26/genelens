import {preparedAnnotationLabel} from '../shared/prepared-annotation.js';
import {retainExactSelectionState} from '../shared/selection-state.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {featureWorkingRange,featureInspectionContext} from '../shared/feature-working-range.js';
import {motifAnnotationSourceKey} from '../shared/motif-annotation-preparation.js';
import {createNeverIssuedFailure,createOperationIssueTicket,isNeverIssuedFailure} from '../shared/never-issued-operation.js';
import * as recoveryJournal from './recovery-journal.js';
import {nativeSelectionSource} from './workspace-selection-focus.js';

export function createWorkspaceAnnotationCommands({historyIndex,state,work,user,activeStrand,interactionMode,preparedNote,color,range,annotation,annotationFormIntent,shownView,socket,workRef,statusIdentity,committedDraftAcceptance,loadGeneration,selectionIntent,exactSelectionScope=selectionIntent,captureModalSession,isCurrentModalSession,action,setSelected,setPropertiesOpen,setRange,setEditSequence,setNoteEditor,setNotice,setNumericPinBoundary,setInteractionMode,setContextMenu,setLensOpen,setFocusToken,setAnnotation,isCurrentInteraction=()=>true}){
  const formGeneration=annotationFormIntent.current,formSelection=selectionIntent.capture(),formSession=captureModalSession();
  const featureGeneration=loadGeneration.current;
  const featureSource=workRef.current?.state;
  const featureViewer=work?.owner!==user?.id&&work?.roles?.[user?.id]==='viewer';
  function ownsWorkingCommand(localTarget=true,allowReadOnly=false){
    const currentWork=workRef.current,current=currentWork?.state,actor=user?.id;
    const viewer=currentWork?.owner!==actor&&currentWork?.roles?.[actor]==='viewer';
    if(!isCurrentInteraction()||!work?.id||!actor||currentWork?.id!==work.id||statusIdentity.current?.userId!==actor||historyIndex!==null||committedDraftAcceptance.current?.historyIndex!==null||loadGeneration.current!==featureGeneration||!featureSource||!current||viewer!==featureViewer||viewer&&!allowReadOnly)return false;
    const sameSource=(left,right)=>left.genome===right.genome&&left.chrom===right.chrom&&left.start===right.start&&left.sequence===right.sequence&&left.sequenceRevision?.id===right.sequenceRevision?.id&&declaredSourceVersion(left)===declaredSourceVersion(right);
    if(!sameSource(current,featureSource))return false;
    return !localTarget||!state.browsingReference&&sameSource(state,current);
  }
  function selectFeature(f) {
    const current=workRef.current?.state;
    if(!f||!work||!current||!featureSource||!ownsWorkingCommand(false,true))return false;
    if(f.track){
      const previousTrack=(featureSource.tracks||[]).find(track=>track.id===f.track),currentTrack=(current.tracks||[]).find(track=>track.id===f.track);
      const previousVersion=previousTrack?declaredSourceVersion(previousTrack):null,currentVersion=currentTrack?declaredSourceVersion(currentTrack):null;
      if((previousVersion!==null||currentVersion!==null)&&previousVersion!==currentVersion)return false;
    }
    const currentViewer=workRef.current?.owner!==user?.id&&workRef.current?.roles?.[user?.id]==='viewer';
    if (historyIndex !== null||committedDraftAcceptance.current?.historyIndex!==null||currentViewer!==featureViewer||workRef.current?.id!==work.id||statusIdentity.current?.userId!==user?.id||loadGeneration.current!==featureGeneration||current?.genome!==featureSource?.genome||current?.chrom!==featureSource?.chrom||current?.start!==featureSource?.start||current?.sequence!==featureSource?.sequence||current?.sequenceRevision?.id!==featureSource?.sequenceRevision?.id||declaredSourceVersion(current)!==declaredSourceVersion(featureSource)) return false;
    setSelected(f);
    setPropertiesOpen(true);
    const ownsSource=workRef.current?.id===work.id&&statusIdentity.current?.userId===user?.id&&committedDraftAcceptance.current?.historyIndex===null&&current?.genome===state.genome&&current?.chrom===state.chrom&&current?.start===state.start&&current?.sequence===state.sequence&&current?.sequenceRevision?.id===state.sequenceRevision?.id;
    const r=ownsSource?featureWorkingRange(f,{workspaceId:work.id,state:current}):null;
    if (r) {
      setRange(r);
      setEditSequence(state.sequence.slice(r.start, r.end));
      socket.current?.readyState === 1 &&
        socket.current.send(
          JSON.stringify({ type: "cursor", position: r.start }),
        );
    }
    const inspectionContext=!r?featureInspectionContext(f,{workspaceId:work.id,state,documentState:current}):null;
    if(!r&&(inspectionContext?.status!=='available'||inspectionContext.end<inspectionContext.start||inspectionContext.end===inspectionContext.start&&!inspectionContext.boundary))return true;
    if(currentViewer)return true;
    action("selection", {
      start: r?r.start+current.start:inspectionContext.start,
      end: r?r.end+current.start:inspectionContext.end,
      name: f.name || f.label,
      ...(!r?{sourceContext:{domain:inspectionContext.domain,genome:inspectionContext.genome,chrom:inspectionContext.chrom,start:inspectionContext.start,end:inspectionContext.end,sourceVersion:f.sourceVersion??null,inspectionOnly:true}}:{}),
    }).catch(() => {});
    return true;
  }
  function sceneSelectFeature(feature) {
    if(selectFeature(feature)===false)return;
    setPropertiesOpen(false);
  }
  async function placePin({ offset, strand = activeStrand, label, color: pinColor, presentation, openEditor = true }) {
    if (!ownsWorkingCommand()) return;
    const workspaceId=workRef.current?.id,actor=user?.id;
    if(!workspaceId||workspaceId!==work.id||!actor||statusIdentity.current?.userId!==actor||committedDraftAcceptance.current.historyIndex!==null)return;
    const selection=selectionIntent.capture(),generation=loadGeneration.current,session=captureModalSession(),focus=document.activeElement;
    const ownsPresentation=()=>ownsWorkingCommand()&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&isCurrentModalSession(session)&&selectionIntent.isCurrent(selection)&&committedDraftAcceptance.current.historyIndex===null;
    let event;
    try{
      event = await action("annotation", { kind: interactionMode === "text" ? "text" : "pin", anchor: { kind: "boundary", boundary: offset }, start: offset, end: offset, boundary: offset, strand,
        label: preparedAnnotationLabel(label,preparedNote,offset), color: pinColor || color, presentation });
    }catch(error){if(ownsPresentation())throw error;return;}
    // The original annotation stays durable; a newer selection/tool/modal or
    // connected focus destination owns presentation, even before React commits.
    if(!ownsPresentation()||document.activeElement!==focus)return event;
    // Numeric placements already have an editable note field. A late save must
    // not open an autofocus editor and steal the user's next boundary entry.
    if (openEditor) setNoteEditor(event.id);
    setRange({ start: offset, end: offset }); setNotice(`Pin saved at boundary ${offset}.`);
    return event;
  }
  function chooseTool(mode) {
    setNumericPinBoundary(null);
    setInteractionMode(mode); setContextMenu(null);
  }
  function selectRange(r, persist = true, options={}) {
    if (!ownsWorkingCommand(true,true)) return;
    // Read-only users may inspect a local range, never persist it or annotate.
    persist=persist&&ownsWorkingCommand();
    let selectedWriteReceipt;
    const target={
      name: "Selected sequence",
      kind: "Selection",
      selectionSource:nativeSelectionSource(work,user.id),
      start: r.start + state.start,
      end: r.end + state.start,
    };
    const apply=()=>{
      if(!ownsWorkingCommand(true,!persist))return;
      setRange(persist?r:previous=>ownsWorkingCommand(true,true)?retainExactSelectionState(previous,r):previous);
      setEditSequence(state.sequence.slice(r.start, r.end));
      selectedWriteReceipt=setSelected(persist?target:previous=>ownsWorkingCommand(true,true)?retainExactSelectionState(previous,target):previous);
    };
    if (!persist) {
      selectionIntent.submit(r,{owner:work?.id,user:user?.id,state,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state),strand:activeStrand,historyIndex},apply);
      return options.returnWriteReceipt?{receipt:selectedWriteReceipt}:undefined;
    }
    const payload={kind:r.start===r.end?'boundary':r.end-r.start===1?'base':'interval',start:r.start,end:r.end,boundary:r.start,strand:activeStrand,name:'Sequence range'};
    if(options.selectOnly){const completion=submitExactSelection('contiguous',payload,apply);return options.returnWriteReceipt?{receipt:selectedWriteReceipt,completion}:completion;}
    apply();
    if (shownView.span <= 180 && interactionMode !== "highlight") setLensOpen(true);
    setFocusToken(value => value + 1);
    if (interactionMode === "highlight" && r.end > r.start) action("annotation", { kind: "highlight", start: r.start, end: r.end, label: "Highlight", strand: activeStrand, color }).catch(() => {});
    socket.current?.readyState === 1 &&
      socket.current.send(
        JSON.stringify({ type: "cursor", position: r.start }),
      );
    action("selection", {
      kind: r.start === r.end ? "boundary" : r.end - r.start === 1 ? "base" : "interval",
      start: r.start, end: r.end, boundary: r.start, strand: activeStrand,
      name: "Sequence range",
    }).catch(() => {});
  }
  async function annotate(p,options={}) {
    const manual=!p,actor=user?.id,workspaceId=work.id,generation=loadGeneration.current;
    try {
      if(options.expectedOwner){const expected=options.expectedOwner,current=workRef.current,identity={workspaceId:expected.workspaceId,userId:expected.userId,operationId:options.operationId,type:'annotation'};if(current?.id!==expected.workspaceId||statusIdentity.current?.userId!==expected.userId||loadGeneration.current!==expected.generation||committedDraftAcceptance.current?.historyIndex!==expected.historyIndex||expected.historyIndex!==null||!isCurrentModalSession(expected.session)||motifAnnotationSourceKey(current.state)!==expected.sourceKey)throw createNeverIssuedFailure('The original motif annotation context changed before issue.',{ticket:options.issueTicket,identity,readJournalEntries:()=>recoveryJournal.list({workspaceId:identity.workspaceId,userId:identity.userId})});}
      if(!ownsWorkingCommand(p?.anchor?.domain!=='reference')){
        if(options.propagateError)throw createNeverIssuedFailure('The original annotation source changed before issue.',{ticket:options.issueTicket,identity:{workspaceId,userId:actor,operationId:options.operationId,type:'annotation'},readJournalEntries:()=>recoveryJournal.list({workspaceId,userId:actor})});
        return;
      }
      if(manual&&(annotationFormIntent.current!==formGeneration||!selectionIntent.isCurrent(formSelection)||!isCurrentModalSession(formSession)||exactSelections().length||workRef.current.state.selection?.kind==='interval-set')){
        const outstanding=exactSelections(),message=outstanding.some(record=>record.phase==='pending')?'Wait for the current selection to be confirmed before saving an annotation.':outstanding.length?'The selection outcome is unconfirmed. Choose and confirm one contiguous interval before saving an annotation.':workRef.current.state.selection?.kind==='interval-set'?'The current selection contains separate intervals. Choose one confirmed contiguous interval before saving an annotation.':'The selection or annotation preparation changed. Review the current target before saving.';
        if(options.propagateError)throw new Error(message);if(isCurrentModalSession(formSession))setNotice(message);return;
      }
      const event=options.propagateError?await action("annotation",p||{...range,label:annotation,color},false,null,options.operationId,options.issueTicket):await action("annotation", p || { ...range, label: annotation, color });
      if(manual&&ownsWorkingCommand()&&annotationFormIntent.current===formGeneration&&selectionIntent.isCurrent(formSelection)&&isCurrentModalSession(formSession)&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===historyIndex){annotationFormIntent.current++;setAnnotation("");}
      return event;
    } catch(error) {if(options.propagateError)throw error;}
  }
  const exactSelections=()=>selectionIntent.getSelectionSnapshot?.(exactSelectionScope)||[];
  function confirmedExactRange(event,origin,requested){
    const current=workRef.current,events=current?.events,selected=current?.state.selection,p=event?.payload;
    if(!ownsWorkingCommand()||current.id!==origin.workspaceId||!origin.prefix||!Number.isSafeInteger(current.revision)||!Array.isArray(events)||events.length<current.revision||!Number.isSafeInteger(event?.revision)||event.revision<=origin.revision||event.revision>current.revision||events[event.revision-1]?.id!==event.id||!origin.prefix.every((id,index)=>events[index]?.id===id))return false;
    if(events.slice(event.revision,current.revision).some(row=>!row||['selection','browse','load','restore','batch','edit'].includes(row.type)))return false;
    return event.type==='selection'&&event.userId===user.id&&p&&['kind','start','end','boundary','strand','name'].every(key=>Object.is(p[key],requested[key]))&&['base','interval','boundary'].includes(p.kind)&&selected?.targetKind===p.kind&&selected.domain==='project'&&selected.assembly===current.state.genome&&selected.contig===current.state.chrom&&selected.start===p.start&&selected.end===p.end&&selected.strand===p.strand;
  }
  async function submitExactSelection(kind,payload,apply,onTicket){
    if(!ownsWorkingCommand()||!selectionIntent.isCurrent(formSelection)||!isCurrentModalSession(formSession))return;
    if(exactSelections().some(record=>record.phase==='pending'))throw new Error('Wait for the current exact selection to be confirmed.');
    const current=workRef.current,prefix=Number.isSafeInteger(current.revision)&&current.revision>=0&&Array.isArray(current.events)&&current.events.length>=current.revision?current.events.slice(0,current.revision).map(event=>event?.id):null,origin={workspaceId:current.id,revision:current.revision,prefix:prefix?.every(id=>typeof id==='string'&&id.length)?prefix:null};
    const operationId=crypto.randomUUID(),identity={workspaceId:work.id,userId:user.id,operationId,type:'selection'},issueTicket=createOperationIssueTicket(identity),ticket=selectionIntent.beginSelection(exactSelectionScope,kind,operationId);
    if(!ticket)return;
    onTicket?.(ticket);
    try{
      apply?.();
      if(!ownsWorkingCommand()||!isCurrentModalSession(formSession)){selectionIntent.settleSelection(ticket,'never-issued');return;}
      const event=await action('selection',payload,false,null,operationId,issueTicket);
      if(event?.id===operationId&&event.type==='selection'&&event.userId===identity.userId)selectionIntent.settleSelection(ticket,kind==='contiguous'&&confirmedExactRange(event,origin,payload)?'confirmed-contiguous':'acknowledged');
      else selectionIntent.settleSelection(ticket,'unconfirmed');
      return event;
    }catch(error){selectionIntent.settleSelection(ticket,isNeverIssuedFailure(error,identity)?'never-issued':'unconfirmed');throw error;}
  }
  function selectIntervals(intervals){
    return submitExactSelection('interval-set',{kind:'interval-set',intervals,strand:activeStrand},()=>setLensOpen(false));
  }
  function selectGraphicalIntervals(intervals){let receipt;const completion=submitExactSelection('interval-set',{kind:'interval-set',intervals,strand:activeStrand},()=>setLensOpen(false),ticket=>{receipt=ticket;});return {receipt,completion};}
  function prepareExactRange(r){return selectRange(r,true,{selectOnly:true});}
  function previewExactRange(r){
    const start=r?.start,end=r?.end;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>state.sequence.length)return null;
    if(!ownsWorkingCommand(true,true)||!selectionIntent.isCurrent(formSelection)||!isCurrentModalSession(formSession))return null;
    selectRange({start,end},false);
    return ownsWorkingCommand(true,true)&&isCurrentModalSession(formSession)?selectionIntent.capture():null;
  }
  async function annotateExact(payload,options={}){
    const token=options.selectionToken??formSelection,scope=options.scope??exactSelectionScope;
    if(scope!==exactSelectionScope||!selectionIntent.isCurrent(token)||!selectionIntent.isCurrent(formSelection)||!isCurrentModalSession(formSession)||exactSelections().length||workRef.current?.state.selection?.kind==='interval-set'||!ownsWorkingCommand()){
      const error=new Error('The exact selection is separate, pending, unconfirmed or changed. Choose and confirm one contiguous interval before saving.');
      if(options.propagateError)throw error;return;
    }
    return annotate(payload,options);
  }
  function reconcileExactSelections(){
    if(!ownsWorkingCommand(true,true)||!selectionIntent.isCurrent(formSelection)||!isCurrentModalSession(formSession))return {reconciled:0,remaining:exactSelections().length};
    const current=workRef.current,events=current.events;
    if(!Number.isSafeInteger(current.revision)||!Array.isArray(events)||events.length<current.revision)return {reconciled:0,remaining:exactSelections().length};
    let reconciled=0;
    for(const record of exactSelections())if(record.phase==='unconfirmed'&&record.operationId&&events.slice(0,current.revision).some(event=>event?.id===record.operationId&&event.type==='selection'&&event.userId===user.id)){if(selectionIntent.settleSelection(record.ticket,'acknowledged'))reconciled++;}
    const remaining=exactSelections().length;
    if(remaining)setNotice('The selection outcome is still unconfirmed. Choose and confirm one contiguous interval before saving.');
    else if(reconciled)setNotice('The recorded selection receipt is available. Review the current target before saving.');
    return {reconciled,remaining};
  }
  return {selectFeature,sceneSelectFeature,placePin,chooseTool,selectRange,selectIntervals,selectGraphicalIntervals,annotate,prepareExactRange,previewExactRange,annotateExact,reconcileExactSelections,exactSelectionToken:formSelection};
}
