import {applyAction, mapSelectionAfterEdit, replay} from './model.js';
import {sequenceRevision} from './coordinate-model.js';
import {recordReferenceAnchor} from './record-reference-anchor.js';
import {resolveAnnotationInspection} from './annotation-inspection.js';

/** Private presentation recovery only: never emits a document command. */
export function recoverResumeTarget(saved, workspace) {
  const priorContext=structuredClone({revision:saved?.revision,sequenceRevision:saved?.sequenceRevision,genome:saved?.genome,chrom:saved?.chrom,start:saved?.start,range:saved?.range,selected:saved?.selected,view:saved?.view,browseLocation:saved?.browseLocation});
  const unresolved=reason=>({status:'unresolved',reason,priorContext});
  if(saved?.unresolvedTarget)return {...structuredClone(saved.unresolvedTarget),status:'unresolved'};
  if(!saved||!workspace?.state||!Number.isSafeInteger(saved.revision)||saved.revision<0||saved.revision>workspace.revision)return unresolved('Saved revision is not available.');
  if(saved.genome!==workspace.state.genome||saved.chrom!==workspace.state.chrom)return unresolved('The working sequence source changed.');
  const events=workspace.events||[];
  if(events.length!==workspace.revision||events.some((event,i)=>(event.revision??i+1)!==i+1))return unresolved('Complete intervening event lineage is unavailable.');
  try {
    let state=replay(workspace.initial,events,saved.revision);
    if(state.genome!==saved.genome||state.chrom!==saved.chrom||saved.start!==undefined&&saved.start!==state.start||saved.sequenceRevision&&saved.sequenceRevision!==sequenceRevision(state).id)return unresolved('Saved target source or sequence revision does not match recorded history.');
    if(saved.revision!==workspace.revision&&!saved.sequenceRevision)return unresolved('Legacy target lacks a sequence revision needed for safe remapping.');
    let range=saved.range?{...saved.range,kind:saved.range.start===saved.range.end?'boundary':'interval',domain:'project'}:null;
    let selected=saved.selected,annotationInspection=null;
    const annotationRecord=inspection=>{
      return {...structuredClone(inspection.annotation),name:inspection.annotation.label||inspection.annotation.kind,inspectionTarget:structuredClone(saved.selected.inspectionTarget),domain:inspection.domain,genome:inspection.assembly,chrom:inspection.contig,start:inspection.domain==='reference'?inspection.start:state.start+inspection.start,end:inspection.domain==='reference'?inspection.end:state.start+inspection.end};
    };
    if(selected?.inspectionTarget){
      const identity=selected.inspectionTarget;
      if(identity.type!=='saved-annotation'||identity.workspaceId!==workspace.id||typeof identity.annotationId!=='string'||!identity.annotationId)return unresolved('Saved annotation identity is malformed or belongs to another workspace.');
      const original=resolveAnnotationInspection(selected,{workspaceId:workspace.id,documentState:state});
      annotationInspection=resolveAnnotationInspection(selected,{workspaceId:workspace.id,documentState:workspace.state});
      if(original?.status!=='active'||annotationInspection?.status!=='active')return unresolved(annotationInspection?.reason||original?.reason||'The saved annotation is unavailable.');
      selected=annotationRecord(original);
    }
    const referenceAnchor=recordReferenceAnchor(selected);
    const reference=selected?.domain==='reference'||selected?.anchor?.domain==='reference'||selected?.anchor?.coordinateDomain==='reference'||!!referenceAnchor;
    if(reference&&selected?.anchor&&!referenceAnchor)return unresolved('Selected reference anchor is invalid; its immutable coordinates need review.');
    const foreign=selected&&(selected.genome&&selected.genome!==state.genome||selected.chrom&&selected.chrom!==state.chrom||selected.anchor?.assembly&&selected.anchor.assembly!==state.genome||selected.anchor?.contig&&selected.anchor.contig!==state.chrom);
    if(foreign&&!reference)return unresolved('Selected target belongs to a different source.');
    // Broker records retain source anchors while their visible fragments may
    // follow a working construct. Explicit reference annotations remain fixed.
    const projectedReference=referenceAnchor&&selected?.anchor?.coordinateDomain==='reference'&&!saved.browseLocation&&referenceAnchor.assembly===state.genome&&referenceAnchor.contig===state.chrom&&selected.start>=state.start&&selected.end<=state.start+state.sequence.length;
    const independentReference=!!referenceAnchor&&!projectedReference;
    let rangeRecovery=null;
    let target=selected&&!annotationInspection&&(!reference||projectedReference)?{start:selected.start-state.start,end:selected.end-state.start,kind:selected.start===selected.end?'boundary':'interval',domain:'project'}:null;
    const valid=t=>!t||Number.isSafeInteger(t.start)&&Number.isSafeInteger(t.end)&&t.start>=0&&t.end>=t.start&&t.end<=state.sequence.length;
    if(!valid(range)&&independentReference){range=null;rangeRecovery={status:'unresolved',reason:'Prior working range is outside its recorded sequence.'};}
    if(!valid(range)||!valid(target))return unresolved('Saved project target is outside its recorded sequence.');
    const view=structuredClone(saved.view||{}),center=view.center-state.start;
    let focal=!saved.browseLocation&&Number.isFinite(center)&&center>=0&&center<=state.sequence.length?{kind:'boundary',domain:'project',start:Math.floor(center),end:Math.floor(center)}:null;
    const fraction=Number.isFinite(center)?center-Math.floor(center):0;
    const later=events.slice(saved.revision);
    if(!focal&&!saved.browseLocation&&state.genome==='custom'&&Number.isFinite(center)&&later.some(event=>event.type==='edit'||event.type==='batch'))return unresolved('The saved camera target is outside the project and has no reference identity.');
    const sourceChange=event=>['load','restore'].includes(event.type)||event.type==='batch'&&event.payload.actions.some(sourceChange);
    for(const event of later){
      if(sourceChange(event))return unresolved('An intervening load or restore replaced the target context.');
      for(const [name,value] of [['range',range],['target',target],['focal',focal]]){
        if(!value)continue;
        const mapped=mapSelectionAfterEdit(value,state,event);
        if(!mapped||mapped.mappingStatus==='partially-mapped'){
          if(name==='range'&&independentReference){range=null;rangeRecovery={status:'unresolved',reason:'Prior working range was removed or only partially survives.'};continue;}
          return unresolved(`The saved ${name} was removed or only partially survives.`);
        }
        if(name==='range')range=mapped;else if(name==='target')target=mapped;else focal=mapped;
      }
      state=applyAction(state,event);
    }
    if(sequenceRevision(state).id!==sequenceRevision(workspace.state).id||state.sequence!==workspace.state.sequence||state.start!==workspace.state.start)return unresolved('Current sequence does not match the recorded event lineage.');
    if(focal)view.center=state.start+focal.start+fraction;
    // References are immutable coordinates. Project feature metadata is retained
    // as prior context, not re-certified scientific evidence for an edited locus.
    // Camera focus and native range have their own biological identities. The
    // saved schema does not bind either to an inspected annotation, even when
    // their coordinates happen to coincide. Only the inspected record follows
    // the canonical annotation identity, including its boundary/segment shape.
    const mappedSelected=annotationInspection?annotationRecord(annotationInspection):selected?reference&&!projectedReference?structuredClone(selected):{...structuredClone(selected),start:state.start+target.start,end:state.start+target.end,...(projectedReference?{displayAnchor:target,referenceAnchor}:{anchor:target}),resumeMapping:{status:later.some(e=>e.type==='edit'||e.type==='batch')?'mapped':'unchanged',priorRevision:saved.sequenceRevision,revision:sequenceRevision(state).id}}:null;
    return {status:'resolved',range:range?{start:range.start,end:range.end}:null,...(rangeRecovery?{rangeRecovery}:{}),selected:mappedSelected,view,priorContext};
  } catch { return unresolved('The saved target could not be mapped through recorded events.'); }
}

export function resumePresentationPolicy(saved, workspace, userId) {
  if(!saved||!Number.isSafeInteger(saved.revision)||saved.genome!==workspace.state.genome||saved.chrom!==workspace.state.chrom)return {browse:false,view:false};
  const later=workspace.events.filter((event,index)=>(event.revision??index+1)>saved.revision);
  const relevant=event=>['load','restore'].includes(event.type)||(!event.userId||event.userId===userId);
  return {
    browse:!later.some(event=>relevant(event)&&['browse','load','restore'].includes(event.type)),
    view:!later.some(event=>relevant(event)&&['view','browse','load','restore'].includes(event.type)),
  };
}
