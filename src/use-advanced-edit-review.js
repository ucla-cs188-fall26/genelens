import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createOrdinarySurfaceFocus} from './ordinary-surface-focus.js';
import {prepareAdvancedEditPreview} from '../shared/advanced-edit-preview.js';
const own=(object,key)=>{const descriptor=object&&typeof object==='object'?Object.getOwnPropertyDescriptor(object,key):null;return descriptor&&Object.hasOwn(descriptor,'value')?descriptor.value:undefined;};

/** One private comparison; existing parent fields and producer own all DNA. */
export function useAdvancedEditReview({sequence,start,range,replacementDNA,strand='+',mutationDisabled,onPrepareEdit,onConfirmEdit,onApplyEdit,reviewScope}){
 const paired=onPrepareEdit!==undefined||onConfirmEdit!==undefined||reviewScope!==undefined,owner=own(reviewScope,'owner'),readCurrent=own(reviewScope,'isCurrent');
 const complete=typeof onPrepareEdit==='function'&&typeof onConfirmEdit==='function'&&owner!==null&&['object','function'].includes(typeof owner)&&typeof readCurrent==='function';
 const ready=paired?complete:typeof onApplyEdit==='function';
 const scope=useMemo(()=>({}),[sequence,start,range.start,range.end,replacementDNA,strand,mutationDisabled,owner,paired,complete]);
 const initial=useMemo(()=>({scope,ticket:{},phase:'idle'}),[scope]),[stored,setStored]=useState(null),choice=stored?.scope===scope?stored:initial,committed=useRef(null),intent=useRef(null),admitting=useRef(false),flight=useRef(null);
 useInsertionEffect(()=>{const entry={scope,choice,owner,readCurrent,ready,mutationDisabled};committed.current=entry;if(intent.current?.scope!==scope)intent.current=choice;return()=>{if(committed.current===entry)committed.current=null;};});
 const editorRootRef=useRef(null),comparisonRef=useRef(null),headingRef=useRef(null),focusOpening=useRef(null),headingObservation=useRef(null);
 function stopObservation(observation){if(observation?.listener){observation.document.removeEventListener?.('focusin',observation.listener);observation.listener=null;}}
 function current(expected=choice,phase='event',closing=null){
  try{
   const entry=committed.current,same=()=>entry&&committed.current===entry&&entry.scope===scope&&expected.scope===scope&&intent.current?.ticket===(closing?.ticket??expected.ticket)&&(entry.choice.ticket===expected.ticket||phase==='prepare'&&entry.choice.ticket===expected.previousTicket);
   if(!same()||phase!=='field'&&(entry.mutationDisabled||!entry.ready))return null;
   if(phase==='confirm'&&(!expected.preview||entry.choice.preview!==expected.preview||entry.choice.receipt!==expected.receipt))return null;
   if(!paired)return entry;
   if(!complete||entry.owner!==owner||typeof entry.readCurrent!=='function')return null;
   return entry.readCurrent(owner)===true&&same()&&entry.readCurrent(owner)===true&&same()?entry:null;
  }catch{return null;}
 }
 function replace(next){intent.current=next;setStored(next);}
 function retire(){stopObservation(headingObservation.current);replace({scope,ticket:{},phase:'idle'});}
 function request(mode,invoker){
  if(admitting.current||choice.phase==='confirming')return;admitting.current=true;
  let retained=false,observation=null;
  try{
   stopObservation(headingObservation.current);
   const root=editorRootRef.current,document=root?.ownerDocument;
   if(invoker&&document&&root.contains(invoker)){
    observation={document,interrupted:false,listener:null};
    observation.listener=event=>{if(event.target!==invoker)observation.interrupted=true;};
    document.addEventListener?.('focusin',observation.listener);
   }
   headingObservation.current=observation;
   if(!current())return;
   const opening={scope,ticket:{},previousTicket:choice.ticket,phase:'preparing',mode,invoker,observation};intent.current=opening;
   const isReviewCurrent=phase=>current(opening,phase)!==null;
   let result;
   try{result=paired?onPrepareEdit(mode,{isReviewCurrent}):{prepared:true,preview:prepareAdvancedEditPreview({mode,state:{sequence,start},range,replacementDNA,strand})};}
   catch(error){if(isReviewCurrent('prepare'))replace({...opening,phase:'invalid',message:error?.message||String(error)});return;}
   if(!isReviewCurrent('prepare'))return;
   if(result?.prepared!==true||!result.preview||paired&&(!result.receipt||typeof result.receipt!=='object')){replace({...opening,phase:'invalid',message:result?.reason||'A current edit review is unavailable. Review this target again.'});return;}
   opening.preview=result.preview;opening.receipt=result.receipt;opening.confirm=paired?()=>onConfirmEdit(result.receipt):()=>onApplyEdit(mode);opening.phase='review';retained=true;replace(opening);
  }finally{if(!retained)stopObservation(observation);admitting.current=false;}
 }
 function visible(node,root){
  try{if(!node||!root||root.isConnected===false||node.isConnected===false||!root.contains(node)||node.disabled||node.closest?.('[hidden],[inert]')||!node.getClientRects?.().length||typeof node.focus!=='function')return false;const style=root.ownerDocument?.defaultView?.getComputedStyle?.(node);return style?.visibility!=='hidden'&&style?.visibility!=='collapse';}catch{return false;}
 }
 function disposeFocus(){stopObservation(focusOpening.current?.opening.observation);focusOpening.current?.controller?.dispose();focusOpening.current=null;}
 useLayoutEffect(()=>()=>{stopObservation(headingObservation.current);disposeFocus();},[scope]);
 useLayoutEffect(()=>{
  if(!choice.preview){disposeFocus();return;}
  if(focusOpening.current?.opening.ticket===choice.ticket)return;
  disposeFocus();const root=editorRootRef.current,heading=headingRef.current,surface=comparisonRef.current,doc=root?.ownerDocument;
  if(!root||!surface||!heading||!doc){stopObservation(choice.observation);return;}
  const opening=choice,request={opening,root,surface,closing:null,controller:null};focusOpening.current=request;
  const same=()=>focusOpening.current===request&&editorRootRef.current===root&&comparisonRef.current===surface&&root.isConnected!==false;
  const owned=()=>same()&&current(opening,request.closing?'field':'confirm',request.closing)!==null&&same();
  if(!owned()){stopObservation(opening.observation);return;}
  request.controller=createOrdinarySurfaceFocus({document:doc,isCurrent:owned,mayRestore:()=>!opening.observation?.interrupted&&visible(opening.invoker,root),readRoot:()=>root,readSurface:()=>surface,schedule:callback=>{callback();return null;},cancel:()=>{}});
  request.controller.capture('advanced-review',opening.invoker);
  const mayReveal=()=>owned()&&headingRef.current===heading&&visible(opening.invoker,root)&&visible(heading,root)&&(doc.activeElement===opening.invoker||doc.activeElement===doc.body);
  const mayFocus=()=>!opening.observation?.interrupted&&mayReveal()&&!opening.observation?.interrupted;
  try{if(mayReveal()){heading.scrollIntoView?.({block:'nearest',inline:'nearest'});if(mayFocus()){stopObservation(opening.observation);heading.focus({preventScroll:true});}}}catch{/* A failed reveal cannot grant focus or edit authority. */}finally{stopObservation(opening.observation);}
 });
 function cancel(){
  if(!current(choice,'field'))return;const next={scope,ticket:{},phase:'idle'},request=focusOpening.current;
  intent.current=next;
  if(request?.opening.ticket===choice.ticket){request.closing=next;request.controller?.restore('advanced-review');}
  if(current(choice,'field',next))setStored(next);
 }

 function close(callback){if(!current(choice,'field'))return;retire();callback?.();}
 function change(kind,event,callback){
  if(typeof callback!=='function'||!current(choice,'field'))return;
  const value=kind==='replacement'?event.target.value:Number(event.target.value),previous=kind==='start'?range.start:kind==='end'?range.end:replacementDNA;
  if(Object.is(value,previous)||!current(choice,'field'))return;
  retire();callback(event);
 }
 function confirm(){
  if(!choice.preview||choice.phase!=='review'||!current(choice,'confirm'))return;
  if(flight.current?.ticket===choice.ticket)return flight.current.promise;
  const attempt={ticket:choice.ticket,promise:null};flight.current=attempt;setStored({...choice,phase:'confirming'});
  let result;try{result=choice.confirm();}catch(error){result=Promise.reject(error);}
  attempt.promise=Promise.resolve(result).then(value=>{
   if(current(choice,'confirm'))setStored({...choice,phase:'handled',message:value?.issued===false?'This review was not sent. '+(value.reason||'Prepare a current review.'):'Review confirmed. See edit status for the operation outcome.'});return value;
  },error=>{if(current(choice,'confirm'))setStored({...choice,phase:'handled',message:error?.message||String(error)});});
  return attempt.promise;
 }
 const unavailable=mutationDisabled?'Editing is unavailable in this workspace context.':!ready?'The advanced edit review connection is unavailable. Reopen the editor before applying DNA.':null;
 return {request,cancel,close,change,confirm,editorRootRef,comparisonRef,headingRef,ready,fieldsReady:!paired||complete,unavailable,review:choice.preview?choice:null,message:choice.message||'',readPreview:()=>current(choice,'confirm')?choice.preview:null};
}
