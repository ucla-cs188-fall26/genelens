import {readReferenceStreamPresentationRoot} from '../shared/reference-stream-presentation.js';
const increment=value=>value+1;

// Notification only: this cannot return/register DNA or renew an old root.
// The actual viewport producer must build and publish a NEW genuine root.
export async function prepareReferenceViewportRepublisher(root,{identity,contextRef,dispatch,storeRef,rebuildStore,onIdle,signal}){
 let origin=readReferenceStreamPresentationRoot(root);
 if(!origin?.hasRoot()||!origin.isCurrent())throw new DOMException('Reference producer retired.','AbortError');
 let grant=await root.prepareProducerControl({signal});
 try{
  if(signal?.aborted||!origin.hasRoot()||!origin.isCurrent()||!root.ownsProducerControl(grant))throw new DOMException('Reference producer retired.','AbortError');
  let expected=new WeakRef(identity),context=new WeakRef(contextRef),target=new WeakRef(dispatch),store=new WeakRef(storeRef),resetStore=new WeakRef(rebuildStore),idle=new WeakRef(onIdle),active=true,requested=null;
  identity=null;contextRef=null;dispatch=null;storeRef=null;rebuildStore=null;onIdle=null;origin=null;
  const current=()=>{const row=context?.deref()?.current,token=expected?.deref();return active&&grant?.isCurrent()===true&&!!token&&row?.identity===token&&(!row.isCurrent||row.isCurrent())&&(!row.intent||row.intent.isCurrent());};
  const control=Object.freeze({isCurrent:current,request(){
   if(!current()||requested||!target?.deref())return false;
   requested=Object.freeze({});
   if(store?.deref()?.current?.store.stats().disposed)resetStore?.deref()?.(increment);
   target.deref()(increment);return true;
  },idle(){if(current())idle?.deref()?.();},pending:()=>current()?requested:null,settle(attempt){if(!attempt||requested!==attempt)return false;requested=null;return true;},retire(){
   if(!active)return;active=false;requested=null;expected=null;context=null;target=null;store=null;resetStore=null;idle=null;
   const held=grant;grant=null;held.release();
  }});
  root.bindRepublisher(control,grant);root=null;return control;
 }catch(error){grant?.release();throw error;}
 finally{root=null;identity=null;contextRef=null;dispatch=null;storeRef=null;rebuildStore=null;onIdle=null;origin=null;}
}
