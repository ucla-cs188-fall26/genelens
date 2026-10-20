import {declaredSourceVersion} from '../shared/local-layer-state.js';

/** Per-render command adapters; App retains all canonical state and ownership. */
export function createAutomaticResultCommands({work,user,historyIndex,workRef,statusIdentity,loadGeneration,readCommittedHistory,isCurrentInteraction,readAutomaticContext,displayState,workingStrand,setSelected,setPropertiesOpen,frameWorkingDNA,updateView,navigate,fail}){
 const generation=loadGeneration.current,original=work?.state,revision=work?.revision,head=work?.events?.[revision-1]?.id??null;
 const same=(a,b)=>a&&b&&a.genome===b.genome&&a.chrom===b.chrom&&a.start===b.start&&a.sequence===b.sequence&&a.sequenceRevision?.id===b.sequenceRevision?.id&&declaredSourceVersion(a)===declaredSourceVersion(b);
 const owns=(expectedGeneration=generation)=>{
  const current=workRef.current;
  return isCurrentInteraction()&&historyIndex===null&&readCommittedHistory()===null&&current?.id===work?.id&&!!user?.id&&statusIdentity.current?.userId===user.id&&loadGeneration.current===expectedGeneration&&same(current.state,original)&&Number.isInteger(revision)&&current.revision>=revision&&(current.events?.[revision-1]?.id??null)===head&&!current.events.slice(revision).some(event=>['edit','batch','load','restore'].includes(event.type));
 };
 function command(feature,{zoom=false,owner,inspect=true}={}){
  if(!owns()||owner!==work.id||feature?.localAnalysis!==true)return;
  const source=feature.provenance?.source,context=readAutomaticContext();
  if(!source||context?.owner!==owner||context.historyIndex!==null||!['project','reference'].includes(source.domain)||['genome','chrom','start','sequence','revision','domain'].some(key=>source[key]!==context[key])||(source.sourceVersion??null)!==(context.sourceVersion??null))return;
  const {start,end}=feature;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||feature.domain!==source.domain||feature.genome!==source.genome||feature.chrom!==source.chrom)return;
  if(inspect){setSelected(feature);setPropertiesOpen(true);}
  if(!zoom)return;
  const patch={center:(start+end)/2,span:Math.max(36,end-start),sceneLevel:'sequence',geneView:false,camera:null};
  if(source.domain==='project'){
   const current=workRef.current.state;
   if(source.sequence!==current.sequence||source.revision!==(current.sequenceRevision?.id||'initial')||source.start!==current.start||source.genome!==current.genome||source.chrom!==current.chrom||(source.sourceVersion??null)!==(declaredSourceVersion(current)??null))return fail('This result uses an unsaved sequence draft. Save or reconcile the original draft and refresh before framing its bases.');
   const range=feature.workingRange;
   if(!range||!Number.isSafeInteger(range.start)||!Number.isSafeInteger(range.end)||range.start<0||range.end>current.sequence.length||range.end<=range.start||start!==current.start+range.start||end!==current.start+range.end)return fail('This result has no verified interval in the current working DNA.');
   return frameWorkingDNA({...patch,strand:workingStrand},{restoreTarget:false});
  }
  const anchor=feature.anchor;
  if(anchor?.domain!=='reference'||anchor.assembly!==source.genome||anchor.contig!==source.chrom||anchor.start!==start||anchor.end!==end)return fail('This result has no verified reference interval.');
  if(anchor.assembly!==displayState.genome)return fail("Switch to the result's assembly before framing it.");
  if(anchor.contig===displayState.chrom)return updateView(patch);
  const expectedGeneration=generation+1;
  try{return Promise.resolve(navigate({chrom:anchor.contig,start,end})).catch(error=>{
   if(owns(expectedGeneration))fail(error.message);
  });}catch(error){if(owns()||owns(expectedGeneration))fail(error.message);}
 }
 const onSelect=(feature,options)=>command(feature,options);
 const focus=(feature,{owner}={})=>command(feature,{owner,zoom:true,inspect:false});
 return {onSelect,focus};
}
