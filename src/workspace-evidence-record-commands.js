import {featureInspectionContext,featureWorkingRange} from '../shared/feature-working-range.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';

/** Existing document/context authority, shared by evidence surfaces and cards. */
export function createEvidenceRecordCommands({work,user,historyIndex,documentState,displayState,sourceTracks=displayState.tracks||[],workingStrand,workRef,statusIdentity,loadGeneration,readCommittedHistory,readSceneCardContext,isCurrentInteraction,selectFeature,sceneSelectFeature,setSelected,setPropertiesOpen,setRange,setReplayView,frameWorkingDNA,updateView,navigate,fail}){
 const generation=loadGeneration.current,revision=work.revision,head=work.events[revision-1]?.id??null,original=work.state;
 const owns=(expectedGeneration=generation)=>{
  const current=workRef.current;
  return isCurrentInteraction()&&current?.id===work.id&&statusIdentity.current?.userId===user.id&&readCommittedHistory()===historyIndex&&loadGeneration.current===expectedGeneration&&current.state===original&&current.revision>=revision&&(current.events[revision-1]?.id??null)===head&&!current.events.slice(revision).some(event=>['edit','batch','load','restore'].includes(event.type));
 };
 const admitted=feature=>!!readSceneCardContext()&&owns()&&automaticGateCurrent(feature?.[AUTOMATIC_PRESENTATION_GATE]);
 async function focus(feature,{recordedTarget=false}={}){
  if(!admitted(feature))return;
  let recordedContext=null,recordedRange=null;
  if(recordedTarget&&feature.inspectionTarget){
   const target=feature.inspectionTarget,anchor=feature.anchor,boundary=anchor?.kind==='boundary';
   const valid=target.type==='saved-annotation'&&target.workspaceId===work.id&&typeof target.annotationId==='string'&&target.annotationId===feature.id&&['project','reference'].includes(anchor?.domain)&&typeof anchor.assembly==='string'&&typeof anchor.contig==='string'&&Number.isSafeInteger(feature.start)&&Number.isSafeInteger(feature.end)&&feature.start>=0&&(boundary?feature.end===feature.start:feature.end>feature.start);
   if(!valid)return fail('This recorded annotation has no verified original target.');
   if(anchor.domain==='project'){
    const start=feature.start-documentState.start,end=feature.end-documentState.start;
    if(anchor.assembly!==documentState.genome||anchor.contig!==documentState.chrom||start<0||end>documentState.sequence.length||start!==anchor.start||end!==anchor.end)return fail('This recorded annotation belongs to another working source or lies outside its bounds.');
    recordedRange={start,end};
   }else if(feature.start!==anchor.start||feature.end!==anchor.end)return fail('This recorded reference annotation has inconsistent original coordinates.');
   recordedContext={status:'available',domain:anchor.domain,genome:anchor.assembly,chrom:anchor.contig,start:feature.start,end:feature.end,boundary};
  }
  const context=recordedContext||featureInspectionContext(feature,{workspaceId:work.id,state:displayState,documentState,sourceTracks});
  if(context?.status!=='available')return fail(context?.reason||'This record has no verified source interval.');
  const track=sourceTracks.find(item=>item.id===feature.track);
  if(feature.sourceVersion!=null&&feature.sourceVersion!==declaredSourceVersion(track||documentState))return fail('The original evidence source changed; inspect the current record before framing.');
  const {genome,chrom,start,end}=context,patch={center:(start+end)/2,span:Math.max(24,(end-start)*1.2),sceneLevel:end-start>=5e6?'chromosome':'sequence',geneView:false,camera:null};
  if(context.domain==='project'){
   const range=recordedRange||featureWorkingRange(feature,{workspaceId:work.id,state:documentState,sourceTracks});
   if(!range||genome!==documentState.genome||chrom!==documentState.chrom)return fail('This record has no verified target in the opened working DNA.');
   const localPatch={...patch,center:documentState.start+(range.start+range.end)/2,span:Math.max(24,(range.end-range.start)*1.2),strand:workingStrand};
   if(historyIndex!==null){setReplayView(previous=>owns()?{...documentState.view,...previous,...localPatch}:previous);return;}
   return frameWorkingDNA(localPatch,{restoreTarget:false});
  }
  if(historyIndex!==null){
   if(genome!==displayState.genome||chrom!==displayState.chrom)return fail('This record belongs to another historical source; the current project was not navigated.');
   setReplayView(previous=>owns()?{...documentState.view,...previous,...patch}:previous);return;
  }
  if(genome!==displayState.genome)return fail("Switch to the record's assembly before opening its region.");
  if(chrom===displayState.chrom)return updateView(patch);
  let requested=generation;
  // Fetch a surrounding window for a point without changing its source target.
  const destination=context.boundary?{chrom,start:Math.max(0,start-12),end:Math.min(5e9,start+12)}:{chrom,start,end:Math.max(start+1,end)};
  try{const pending=navigate(destination);requested=loadGeneration.current;await pending;}
  catch(error){if(owns(requested))fail(error.message);}
 }
 function select(feature,{zoom=false,scene=false}={}){
  if(!admitted(feature))return false;
  if(historyIndex!==null){
   setSelected(feature);setPropertiesOpen(!scene);
   const range=featureWorkingRange(feature,{workspaceId:work.id,state:documentState,sourceTracks});if(range)setRange(range);
  }else if((scene?sceneSelectFeature:selectFeature)(feature)===false)return false;
  if(zoom)void focus(feature);
  return true;
 }
 return {select,focus};
}
