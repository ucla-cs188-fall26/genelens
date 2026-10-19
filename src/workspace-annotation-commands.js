import {preparedAnnotationLabel} from '../shared/prepared-annotation.js';
import {retainExactSelectionState} from '../shared/selection-state.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';

export function createWorkspaceAnnotationCommands({historyIndex,state,work,user,activeStrand,interactionMode,preparedNote,color,range,annotation,annotationFormIntent,shownView,socket,workRef,statusIdentity,committedDraftAcceptance,loadGeneration,selectionIntent,captureModalSession,isCurrentModalSession,action,setSelected,setPropertiesOpen,setRange,setEditSequence,setNoteEditor,setNotice,setNumericPinBoundary,setInteractionMode,setContextMenu,setLensOpen,setFocusToken,setAnnotation}){
  const formGeneration=annotationFormIntent.current,formSelection=selectionIntent.capture(),formSession=captureModalSession();
  function selectFeature(f) {
    if (historyIndex !== null) return;
    const referenceInspection=f.domain==='reference'&&f.kind==='Reference interval';
    setSelected(f);
    setPropertiesOpen(true);
    if (!referenceInspection&&(!f.chrom||f.chrom===state.chrom) && (!f.anchor?.contig||f.anchor.contig===state.chrom) && f.start >= state.start && f.end <= state.end) {
      const r = {
        start: Math.max(0, f.start - state.start),
        end: Math.min(state.sequence.length, f.end - state.start),
      };
      setRange(r);
      setEditSequence(state.sequence.slice(r.start, r.end));
      socket.current?.readyState === 1 &&
        socket.current.send(
          JSON.stringify({ type: "cursor", position: r.start }),
        );
    }
    action("selection", {
      start: f.start,
      end: f.end,
      name: f.name || f.label,
      ...(referenceInspection?{sourceContext:{domain:'reference',genome:f.genome,chrom:f.chrom,start:f.start,end:f.end,sourceVersion:f.sourceVersion??null}}:{}),
    }).catch(() => {});
  }
  function sceneSelectFeature(feature) {
    selectFeature(feature);
    setPropertiesOpen(false);
  }
  async function placePin({ offset, strand = activeStrand, label, color: pinColor, presentation, openEditor = true }) {
    if (historyIndex !== null) return;
    const workspaceId=workRef.current?.id,actor=user?.id;
    if(!workspaceId||workspaceId!==work.id||!actor||statusIdentity.current?.userId!==actor||committedDraftAcceptance.current.historyIndex!==null)return;
    const selection=selectionIntent.capture(),generation=loadGeneration.current,session=captureModalSession(),focus=document.activeElement;
    const ownsPresentation=()=>workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&isCurrentModalSession(session)&&selectionIntent.isCurrent(selection)&&committedDraftAcceptance.current.historyIndex===null;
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
  function selectRange(r, persist = true) {
    if (historyIndex !== null) return;
    const target={
      name: "Selected sequence",
      kind: "Selection",
      start: r.start + state.start,
      end: r.end + state.start,
    };
    const apply=()=>{
      setRange(persist?r:previous=>retainExactSelectionState(previous,r));
      setEditSequence(state.sequence.slice(r.start, r.end));
      setSelected(persist?target:previous=>retainExactSelectionState(previous,target));
    };
    if (!persist) {
      selectionIntent.submit(r,{owner:work?.id,user:user?.id,state,genome:state.genome,chrom:state.chrom,start:state.start,sequence:state.sequence,revision:state.sequenceRevision?.id,sourceVersion:declaredSourceVersion(state),strand:activeStrand,historyIndex},apply);
      return;
    }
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
  async function annotate(p) {
    const manual=!p,actor=user?.id,workspaceId=work.id,generation=loadGeneration.current;
    try {
      await action("annotation", p || { ...range, label: annotation, color });
      if(manual&&annotationFormIntent.current===formGeneration&&selectionIntent.isCurrent(formSelection)&&isCurrentModalSession(formSession)&&workRef.current?.id===workspaceId&&statusIdentity.current?.userId===actor&&loadGeneration.current===generation&&committedDraftAcceptance.current?.historyIndex===historyIndex){annotationFormIntent.current++;setAnnotation("");}
    } catch {}
  }
  return {selectFeature,sceneSelectFeature,placePin,chooseTool,selectRange,annotate};
}
