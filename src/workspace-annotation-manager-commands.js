import {markAnnotationInspection,resolveAnnotationInspection} from '../shared/annotation-inspection.js';

/** Pure per-render adapters; canonical refs/modal/context remain owned by App. */
export function createAnnotationManagerCommands({workspaceId,userId,historyIndex,documentState,displayState,workingStrand,selectionAvailable,readOnly,readContext,isCurrentInteraction,action,setSelected,setPropertiesOpen,setRange,setNoteEditor,setModal,frameWorkingDNA,frameOpenedDNA,setReplayView,updateView,navigate,fail}){
 const captured=readContext();
 const current=(requireSession=true)=>{
  if(!captured||!isCurrentInteraction())return null;
  const now=readContext(captured);
  return (!requireSession||now?.currentIntent===true)&&now?.workspaceId===workspaceId&&now.userId===userId&&now.generation===captured.generation&&now.historyIndex===historyIndex&&now.sourceKey===captured.sourceKey?now:null;
 };
 const document=now=>historyIndex===null?now.state:documentState;
 const find=(doc,id)=>{
  const matches=[...(doc?.annotations||[]),...(doc?.deletedAnnotations||[])].filter(item=>item.id===id);
  return matches.length===1?matches[0]:null;
 };
 function onAction(type,payload){
  const now=current(),doc=now&&document(now);
  if(!now||readOnly||historyIndex!==null||!now.canAnnotate) return Promise.reject(new Error('Return to the current editable project before changing its annotations.'));
  if(!['updateAnnotation','removeAnnotation','restoreAnnotation'].includes(type)||!find(doc,payload?.id))return Promise.reject(new Error('This saved annotation is no longer available in the reviewed project.'));
  return action(type,payload);
 }
 function onFocus(record,{zoom=false}={}){
  const now=current();if(!now)return;
  const doc=document(now),annotation=find(doc,record?.id);if(!annotation)return;
  const marked=markAnnotationInspection(annotation,workspaceId),target=resolveAnnotationInspection(marked,{workspaceId,documentState:doc});
  const active=target?.status==='active',reference=annotation.anchor?.domain==='reference';
  const start=active?(reference?target.start:doc.start+target.start):null,end=active?(reference?target.end:doc.start+target.end):null;
  setSelected({...marked,...(active?{start,end,genome:target.assembly,chrom:target.contig}:{}),kind:'Annotation'});setPropertiesOpen(true);
  if(active&&!reference&&historyIndex===null&&(selectionAvailable||zoom)&&(target.boundary||target.fragments.length===1))setRange(target.boundary?{start:target.start,end:target.end}:target.fragments[0]);
  // Close only the already-verified original manager, before a deliberate
  // destination can create a newer modal or advance navigation generation.
  setModal(null);
  if(!zoom||!active)return;
  const patch={center:(start+end)/2,span:Math.max(36,(end-start)*1.3),sceneLevel:end-start>=5e6?'chromosome':'sequence'};
  if(historyIndex!==null){
   if(reference&&(target.assembly!==doc.genome||target.contig!==doc.chrom))return fail('This annotation is outside the displayed historical source; no current project was changed.');
   setReplayView(previous=>current(false)?{...doc.view,...previous,...patch,camera:null}:previous);return;
  }
  if(reference){
   if(target.assembly!==displayState.genome)fail("Switch to the annotation's assembly before focusing it.");
   else if(target.contig!==displayState.chrom)navigate({chrom:target.contig,start,end});
   else updateView(patch);
  }else frameWorkingDNA({...patch,strand:workingStrand,geneView:false,camera:null},{restoreTarget:false});
 }
 function canEditNote(record){
  const now=current();if(!now||readOnly||historyIndex!==null||!now.canAnnotate)return false;
  const annotation=document(now)?.annotations?.find(item=>item.id===record?.id);if(!annotation)return false;
  // This opens App's global text editor, not a spatial scene label. Its
  // actual rendering prerequisite is membership in displayed annotations.
  return displayState.annotations?.some(item=>item.id===annotation.id)===true;
 }
 function onEditNote(id){if(!canEditNote({id}))return;setNoteEditor(id);setModal(null);}
 function onReturnWorking(){if(!current()||historyIndex!==null)return;setModal(null);frameOpenedDNA();}
 return {onAction,onFocus,onEditNote,onReturnWorking,canEditNote};
}
