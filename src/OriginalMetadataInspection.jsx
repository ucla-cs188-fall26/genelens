import React,{useId,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {originalMetadataChunk} from '../shared/original-metadata-chunk.js';
import {originalMetadataPreview} from '../shared/original-metadata-preview.js';

const PAGE=100;
const typeOf=value=>value===null?'null':Array.isArray(value)?'array':typeof value;
const short=value=>value.length>80?`${value.slice(0,80)}… (${value.length} code units; inspect full key)` :value;
const own=(value,key)=>Object.getOwnPropertyDescriptor(value,key);

// Original references only. The navigator never recursively serializes metadata.
export default function OriginalMetadataInspection({selection,value,enabled=true,isCurrent,separateAggregationOriginals=false,summaryLabel="Source feature details"}){
 const owner=useMemo(()=>({}),[selection,value,enabled,isCurrent,separateAggregationOriginals]),committed=useRef(null),[state,setState]=useState(null);
 const navigation=state?.owner===owner?state:null,open=navigation?.open===true;
 const rootRef=useRef(null),headingRef=useRef(null),intent=useRef(null),focusRequest=useRef(null),descriptionId=useId();
 const path=navigation?.path??[],node=path.length?path.at(-1).value:value,page=navigation?.page??0;
 useInsertionEffect(()=>{const captured={owner,navigation,enabled,isCurrent};committed.current=captured;if(intent.current?.owner!==owner)intent.current={owner,navigation};return()=>{if(committed.current===captured)committed.current=null;};});
 // Hiding obsolete navigation is insufficient: remove its ancestor references
 // from owned state before paint, without touching the successor owner's state.
 useLayoutEffect(()=>{setState(previous=>previous&&previous.owner!==owner?null:previous);},[owner]);
 function current(){try{const captured=committed.current,same=()=>enabled&&captured?.owner===owner&&captured.navigation===navigation&&intent.current?.owner===owner&&intent.current.navigation===navigation&&committed.current===captured;return same()&&(!captured.isCurrent||captured.isCurrent()===true)&&same();}catch{return false;}}
 function visible(target,root){try{if(!target||!root||root.isConnected===false||target.isConnected===false||!root.contains(target)||target.disabled||target.closest?.('[hidden],[inert]')||!target.getClientRects?.().length||typeof target.focus!=='function')return false;const style=root.ownerDocument?.defaultView?.getComputedStyle?.(target);return style?.visibility!=='hidden'&&style?.visibility!=='collapse';}catch{return false;}}
 function stopWatching(request){if(request?.onFocus){request.document.removeEventListener?.('focusin',request.onFocus);request.onFocus=null;}}
 function change(patch,invoker){
  if(!current())return;const next={owner,open,path,page,...patch},root=rootRef.current;
  const request=invoker&&visible(invoker,root)?{owner,navigation:next,root,invoker,consumed:false,interrupted:false,document:root.ownerDocument}:null;
  if(!current())return;
  if(request){request.onFocus=event=>{if(event.target!==invoker)request.interrupted=true;};request.document.addEventListener?.('focusin',request.onFocus);}
  if(!current()){stopWatching(request);return;}
  stopWatching(focusRequest.current);intent.current={owner,navigation:next};focusRequest.current=request;setState(next);
 }
 useLayoutEffect(()=>{
  const request=focusRequest.current;if(!request||request.consumed||request.navigation!==navigation||request.owner!==owner)return;request.consumed=true;
  const root=request.root,heading=headingRef.current,doc=root?.ownerDocument;
  const same=()=>focusRequest.current===request&&rootRef.current===root&&headingRef.current===heading&&open&&root?.isConnected!==false;
  const focusUnchanged=()=>!request.interrupted&&(doc?.activeElement===request.invoker||doc?.activeElement===doc?.body&&request.invoker.isConnected===false);
  const mayFocus=()=>same()&&current()&&same()&&visible(heading,root)&&focusUnchanged()&&current()&&same()&&heading.isConnected!==false&&focusUnchanged();
  try{if(mayFocus()){heading.scrollIntoView?.({block:'nearest',inline:'nearest'});if(mayFocus())heading.focus({preventScroll:true});}}catch{/* Failed reveal must not grant focus or navigation. */}finally{stopWatching(request);}
 });
 useLayoutEffect(()=>()=>{stopWatching(focusRequest.current);focusRequest.current=null;},[owner]);
 const view=useMemo(()=>{
  if(!open)return null;
  const type=typeOf(node);
  if(type==='object'||type==='array'){
   const proto=Object.getPrototypeOf(node);
   if(type==='object'&&proto!==Object.prototype&&proto!==null)return {type,error:'This runtime object is not ordinary original JSON metadata.'};
   // Explicit native atomic boundary on this one opened node; never descendants.
   const keys=type==='array'?null:Object.keys(node).filter(key=>!(separateAggregationOriginals&&path.length===1&&path[0].key==='aggregation'&&key==='originalFeatures'));
   return {type,keys,length:type==='array'?node.length:undefined};
  }
  if(['string','number','boolean','undefined','null','bigint'].includes(type))return {type,text:type==='null'?'null':Object.is(node,-0)?'-0':String(node)};
  return {type,error:'This runtime value cannot be displayed as original JSON metadata.'};
 },[open,node,separateAggregationOriginals,path]);
 if(!enabled)return null;
 const length=view?.type==='array'?view.length:view?.keys?.length??view?.text?.length??0;
 const scalar=!!view&&view.text!==undefined,chunk=scalar?originalMetadataChunk(view.text,page):null,pages=scalar?chunk.pages:Math.max(1,Math.ceil(length/PAGE)),at=Math.min(page,pages-1);
 const keyChunk=path.length?originalMetadataChunk(path.at(-1).key,navigation.keyPage??0):null;
 function descend(key,invoker){
  if(!current())return;
  const descriptor=own(node,key);
  if(!descriptor||!Object.hasOwn(descriptor,'value')){change({message:descriptor?'Accessor value unavailable; no getter was called.':'This original array occurrence is missing.'});return;}
  if(current())change({path:[...path,{key,value:descriptor.value}],page:0,keyPage:0,message:null},invoker);
 }
 return <details ref={rootRef} open={open} onToggle={event=>change({open:event.currentTarget.open})}>
  <summary>{summaryLabel}</summary>
  {open&&<>
   <h4 ref={headingRef} tabIndex={-1} aria-describedby={descriptionId}>Original metadata value: {view.type}</h4>
   <p>Original values, not scientific validation. One bounded page is displayed; all original fields and occurrences remain accessible.</p>
   {separateAggregationOriginals&&<p>Attached aggregation originalFeatures are available in Original observed records and its unchanged full export.</p>}
   <nav aria-label="Original metadata path"><button onClick={()=>change({path:[],page:0,keyPage:0,message:null})}>Metadata root</button><button disabled={!path.length} onClick={()=>change({path:path.slice(0,-1),page:0,keyPage:0,message:null})}>Parent metadata value</button><span>{path.length} levels; {path.length>8?'last 8 shown, every ancestor remains reachable through Parent.':'all ancestors shown.'}</span>{path.slice(-8).map((entry,offset)=>{const index=Math.max(0,path.length-8)+offset;return <button key={index} onClick={()=>change({path:path.slice(0,index+1),page:0,keyPage:0,message:null})}>{short(entry.key)}</button>;})}</nav>
   {keyChunk&&<section aria-label="Full original field name"><p>Original field name: {keyChunk.length} code units.</p><pre tabIndex={0} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:160,overflow:'auto'}}>{keyChunk.value}</pre><button disabled={keyChunk.page===0} onClick={()=>{if(keyChunk.page>0)change({keyPage:keyChunk.page-1});}}>Previous field-name chunk</button><button disabled={keyChunk.page>=keyChunk.pages-1} onClick={()=>{if(keyChunk.page<keyChunk.pages-1)change({keyPage:keyChunk.page+1});}}>Next field-name chunk</button></section>}
   <p id={descriptionId} role="status">Type: {view.type}. {scalar?`${length} code units.`:view.error?'':`${length} original ${view.type==='array'?'array occurrences':'own fields'}.`} Page {at+1} of {pages}.</p>
   {view.error?<p role="status">{view.error}</p>:scalar?<pre tabIndex={0} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:300,overflow:'auto'}}>{chunk.value}</pre>:<ol start={at*PAGE+1}>{Array.from({length:Math.min(PAGE,Math.max(0,length-at*PAGE))},(_,offset)=>{
    const index=at*PAGE+offset,key=view.type==='array'?String(index):view.keys[index],descriptor=own(node,key),kind=!descriptor?'missing occurrence':Object.hasOwn(descriptor,'value')?typeOf(descriptor.value):'accessor unavailable',preview=descriptor&&Object.hasOwn(descriptor,'value')?originalMetadataPreview(descriptor.value):null,rowId=`${descriptionId}-row-${index}`;
    return <li key={index} data-original-metadata-index={index}><button aria-describedby={rowId} onClick={event=>descend(key,event?.currentTarget)}>Inspect {short(key)}</button><span id={rowId}> · {kind}{preview&&<> · <code style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{preview.text}</code>{preview.empty&&' (empty string)'}{preview.truncated&&' (truncated preview; Inspect for complete original)'}</>}</span></li>;
   })}</ol>}
   <div role="group" aria-label="Original metadata pages"><button disabled={at===0} onClick={()=>change({page:0})}>First metadata page</button><button disabled={at===0} onClick={()=>change({page:at-1})}>Previous metadata page</button><button disabled={at>=pages-1} onClick={()=>change({page:at+1})}>Next metadata page</button><button disabled={at>=pages-1} onClick={()=>change({page:pages-1})}>Last metadata page</button></div>
   {navigation.message&&<p role="status">{navigation.message}</p>}
  </>}
 </details>;
}
