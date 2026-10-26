import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {createOrdinarySurfaceFocus} from './ordinary-surface-focus.js';
const noSubscribe=()=>()=>{},zeroSnapshot=()=>0;
const own=(object,key)=>{const descriptor=object&&typeof object==='object'?Object.getOwnPropertyDescriptor(object,key):null;return descriptor&&Object.hasOwn(descriptor,'value')?descriptor.value:undefined;};

/** Presentation only; original revision producer owns every resolution request. */
export function usePreservedConflictReview({conflict,range,readOnly,onResolve,onPrepareConflict,onConfirmConflict,reviewScope,readConflictAttempt,subscribeConflictAttempts,conflictAttemptsSnapshot,onReadConflictStatus}){
 const owner=own(reviewScope,'owner'),reader=own(reviewScope,'isCurrent'),readReader=own(reviewScope,'isReadCurrent')??reader,scopeReady=owner!==null&&['object','function'].includes(typeof owner)&&typeof reader==='function',legacy=onPrepareConflict===undefined&&onConfirmConflict===undefined&&reviewScope===undefined,ready=scopeReady&&typeof onPrepareConflict==='function'&&typeof onConfirmConflict==='function';
 useSyncExternalStore(subscribeConflictAttempts??noSubscribe,conflictAttemptsSnapshot??zeroSnapshot,conflictAttemptsSnapshot??zeroSnapshot);
 let attempt=null;try{attempt=readConflictAttempt?.(conflict)??null;}catch{attempt={phase:'unconfirmed'};}
 const [readFlight,setReadFlight]=useState(null),[readNotice,setReadNotice]=useState(null),readFlightRef=useRef(null);
 const scope=useMemo(()=>({}),[owner,ready,legacy,readOnly,conflict.id,conflict.status,conflict.operationId,conflict.parentRevision,conflict.actor,conflict.payload?.start,conflict.payload?.end,conflict.payload?.sequence,range.start,range.end,attempt?.phase]);
 const reading=readFlight?.scope===scope,readMessage=readNotice?.scope===scope?readNotice.message:'';
 const [,publishFlight]=useState(0);
 const initial=useMemo(()=>({scope,ticket:{},phase:'idle'}),[scope]),[stored,setStored]=useState(null),choice=stored?.scope===scope?stored:initial,committed=useRef(null),intent=useRef(null),admitting=useRef(false),flight=useRef(null),rootRef=useRef(null),comparisonRef=useRef(null),headingRef=useRef(null),focus=useRef(null),observation=useRef(null);
 useInsertionEffect(()=>{const captured={scope,choice,owner,reader,readReader,readOnly};committed.current=captured;if(intent.current?.scope!==scope)intent.current=choice;return()=>{if(committed.current===captured)committed.current=null;};});
 useLayoutEffect(()=>{setStored(previous=>previous&&previous.scope!==scope?null:previous);},[scope]);
 function current(expected=choice,phase='event',closing=null){
  try{const captured=committed.current,same=()=>captured&&committed.current===captured&&captured.scope===scope&&expected.scope===scope&&intent.current?.ticket===(closing?.ticket??expected.ticket)&&(captured.choice.ticket===expected.ticket||phase==='prepare'&&captured.choice.ticket===expected.previousTicket);
   if(!same()||captured.readOnly&&phase!=='refresh')return false;
   if(phase==='keep'&&legacy)return same();
   if(!scopeReady||phase!=='keep'&&!ready||captured.owner!==owner||typeof captured.reader!=='function')return false;
   if(phase==='confirm'&&(!expected.preview||captured.choice.preview!==expected.preview||captured.choice.receipt!==expected.receipt))return false;
   const activeReader=phase==='refresh'?captured.readReader:captured.reader;return activeReader(owner)===true&&same()&&activeReader(owner)===true&&same();
  }catch{return false;}
 }
 function stopObservation(record){if(record?.listener){record.document.removeEventListener?.('focusin',record.listener);record.listener=null;}}
 function replace(next){intent.current=next;setStored(next);}
 function visible(node,root){try{if(!node||!root||root.isConnected===false||node.isConnected===false||!root.contains(node)||node.disabled||node.closest?.('[hidden],[inert]')||!node.getClientRects?.().length||typeof node.focus!=='function')return false;const style=root.ownerDocument?.defaultView?.getComputedStyle?.(node);return style?.visibility!=='hidden'&&style?.visibility!=='collapse';}catch{return false;}}
 function disposeFocus(){stopObservation(focus.current?.opening.observation);focus.current?.controller?.dispose();focus.current=null;}
 useLayoutEffect(()=>()=>{stopObservation(observation.current);disposeFocus();},[scope]);
 function request(invoker){
  if(attempt||admitting.current||choice.phase==='confirming'||flight.current?.scope===scope&&!flight.current.settled)return;admitting.current=true;
  let retained=false,watched=null;
  try{
   stopObservation(observation.current);const root=rootRef.current,document=root?.ownerDocument;
   if(invoker&&document&&root.contains(invoker)){watched={document,interrupted:false,listener:null};watched.listener=event=>{if(event.target!==invoker)watched.interrupted=true;};document.addEventListener?.('focusin',watched.listener);}
   observation.current=watched;if(!current())return;
   const opening={scope,ticket:{},previousTicket:choice.ticket,phase:'preparing',invoker,observation:watched};intent.current=opening;
   const isReviewCurrent=phase=>current(opening,phase);let result;
   try{result=onPrepareConflict(conflict,{isReviewCurrent});}catch(error){if(current(opening,'prepare'))replace({...opening,phase:'invalid',message:error?.message||String(error)});return;}
   if(!current(opening,'prepare'))return;
   if(result?.prepared!==true||!result.preview||!result.receipt||typeof result.receipt!=='object'){replace({...opening,phase:'invalid',message:result?.reason||'A current comparison could not be prepared. Review the saved conflict and working target again.'});return;}
   Object.assign(opening,{phase:'review',preview:result.preview,receipt:result.receipt,confirm:()=>onConfirmConflict(result.receipt)});retained=true;replace(opening);
  }finally{if(!retained)stopObservation(watched);admitting.current=false;}
 }
 useLayoutEffect(()=>{
  if(!choice.preview){disposeFocus();return;}if(focus.current?.opening.ticket===choice.ticket)return;
  disposeFocus();const root=rootRef.current,surface=comparisonRef.current,heading=headingRef.current,document=root?.ownerDocument;
  if(!root||!surface||!heading||!document){stopObservation(choice.observation);return;}
  const opening=choice,record={opening,root,surface,closing:null,controller:null};focus.current=record;
  const same=()=>focus.current===record&&rootRef.current===root&&comparisonRef.current===surface&&headingRef.current===heading&&root.isConnected!==false;
  const owned=()=>same()&&current(opening,record.closing?'cancel':'confirm',record.closing)&&same();
  if(!owned()){stopObservation(opening.observation);return;}
  record.controller=createOrdinarySurfaceFocus({document,isCurrent:owned,mayRestore:()=>!opening.observation?.interrupted&&visible(opening.invoker,root),readRoot:()=>root,readSurface:()=>surface,schedule:callback=>{callback();return null;},cancel:()=>{}});record.controller.capture('conflict-review',opening.invoker);
  const mayFocus=()=>!opening.observation?.interrupted&&owned()&&visible(opening.invoker,root)&&visible(heading,root)&&(document.activeElement===opening.invoker||document.activeElement===document.body)&&!opening.observation?.interrupted&&owned();
  try{if(mayFocus()){heading.scrollIntoView?.({block:'nearest',inline:'nearest'});if(mayFocus()){stopObservation(opening.observation);heading.focus({preventScroll:true});}}}catch{/* Failed reveal cannot grant resolution authority. */}finally{stopObservation(opening.observation);}
 });
 function cancel(){
  if(!current())return;const next={scope,ticket:{},phase:'idle'},record=focus.current;stopObservation(observation.current);intent.current=next;
  if(record?.opening.ticket===choice.ticket){record.closing=next;record.controller?.restore('conflict-review');}
  if(current(choice,'cancel',next))setStored(next);
 }
 function confirm(){
  if(choice.phase!=='review'||!current(choice,'confirm'))return;if(flight.current?.ticket===choice.ticket)return flight.current.promise;
  const attempt={scope,ticket:choice.ticket,promise:null,settled:false};flight.current=attempt;setStored({...choice,phase:'confirming'});
  let result;try{result=choice.confirm();}catch(error){result=Promise.reject(error);}
  attempt.promise=Promise.resolve(result).then(value=>{attempt.settled=true;if(committed.current?.scope===scope)publishFlight(value=>value+1);if(current(choice,'confirm')){
   const message=value?.issued===false?'This reviewed application was not sent. '+(value.reason||'Review the current conflict again.'):value?.outcome==='unconfirmed'?'The original resolution outcome is unconfirmed. It may have reached the server. Review the current saved conflict before another choice. '+(value.reason||''):value?.outcome==='rejected'?'The server rejected this attempt. Review the current saved conflict. '+(value.reason||''):'Resolution response received. Review the current saved conflict status.';
   setStored({...choice,phase:'handled',message});}return value;
  },error=>{attempt.settled=true;if(committed.current?.scope===scope)publishFlight(value=>value+1);if(current(choice,'confirm'))setStored({...choice,phase:'handled',message:'The resolution response is unavailable. Review the current saved conflict before another choice. '+(error?.message||String(error))});});return attempt.promise;
 }
 function keep(){if(attempt)return;if(flight.current?.scope===scope&&!flight.current.settled)return;if(typeof onResolve==='function'&&current(choice,'keep'))return onResolve(conflict,'keep-current');}
 const pending=flight.current?.scope===scope&&!flight.current.settled;
 async function readStatus(){
  if(readFlightRef.current?.scope===scope||typeof onReadConflictStatus!=='function')return;
  const request={scope};readFlightRef.current=request;let entered=false;
  try{
   if(!current(choice,'refresh'))return;entered=true;setReadFlight(request);setReadNotice(null);
   await onReadConflictStatus();if(current(choice,'refresh'))setReadNotice({scope,message:'Saved conflict status was read. An unresolved original remains blocked.'});
  }catch{if(current(choice,'refresh'))setReadNotice({scope,message:'Saved conflict status could not be read. The original outcome remains unconfirmed.'});}
  finally{if(readFlightRef.current===request){readFlightRef.current=null;if(entered&&committed.current?.scope===scope)setReadFlight(previous=>previous===request?null:previous);}}
 }
 const unavailable=attempt?(attempt.reason|| (attempt.phase==='confirmed'?'The original resolution is confirmed in saved history. Read the current saved conflict status.':attempt.phase==='pending'?'The original resolution request is pending. Read saved status before another choice.':'The original resolution outcome is unconfirmed. Read saved status before another choice.')):pending?'The original resolution request is still pending. Closing the comparison does not cancel it.':readOnly?'Return to an editable live project to apply a conflict proposal.':!ready?'A current conflict comparison is unavailable. Reopen recovery before applying the proposal.':null;
 return {rootRef,comparisonRef,headingRef,request,cancel,confirm,keep,ready,keepReady:!attempt&&!pending&&typeof onResolve==='function'&&(legacy||scopeReady),unavailable,review:choice.preview?choice:null,message:choice.message||'',attempt,reading,readMessage,readStatus,canReadStatus:!!attempt&&typeof onReadConflictStatus==='function',readPreview:()=>current(choice,'confirm')?choice.preview:null};
}
