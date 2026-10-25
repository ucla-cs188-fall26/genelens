import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {originalMetadataChunk} from '../shared/original-metadata-chunk.js';

const PAGE=100;
const typeOf=value=>value===null?'null':Array.isArray(value)?'array':typeof value;
const short=value=>value.length>80?`${value.slice(0,80)}… (${value.length} code units; inspect full key)` :value;
const own=(value,key)=>Object.getOwnPropertyDescriptor(value,key);

// Original references only. The navigator never recursively serializes metadata.
export default function OriginalMetadataInspection({selection,value,enabled=true,isCurrent,separateAggregationOriginals=false}){
 const owner=useMemo(()=>({}),[selection,value,enabled,isCurrent,separateAggregationOriginals]),committed=useRef(null),[state,setState]=useState(null);
 const navigation=state?.owner===owner?state:null,open=navigation?.open===true;
 const path=navigation?.path??[],node=path.length?path.at(-1).value:value,page=navigation?.page??0;
 useInsertionEffect(()=>{const captured={owner,navigation,enabled,isCurrent};committed.current=captured;return()=>{if(committed.current===captured)committed.current=null;};});
 // Hiding obsolete navigation is insufficient: remove its ancestor references
 // from owned state before paint, without touching the successor owner's state.
 useLayoutEffect(()=>{setState(previous=>previous&&previous.owner!==owner?null:previous);},[owner]);
 function current(){try{const captured=committed.current;if(!enabled||captured?.owner!==owner||captured.navigation!==navigation)return false;return (!captured.isCurrent||captured.isCurrent()===true)&&committed.current===captured;}catch{return false;}}
 function change(patch){if(current())setState({owner,open,path,page,...patch});}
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
 function descend(key){
  if(!current())return;
  const descriptor=own(node,key);
  if(!descriptor||!Object.hasOwn(descriptor,'value')){change({message:descriptor?'Accessor value unavailable; no getter was called.':'This original array occurrence is missing.'});return;}
  if(current())change({path:[...path,{key,value:descriptor.value}],page:0,keyPage:0,message:null});
 }
 return <details open={open} onToggle={event=>change({open:event.currentTarget.open})}>
  <summary>Source feature details</summary>
  {open&&<>
   <p>Original values, not scientific validation. One bounded page is displayed; all original fields and occurrences remain accessible.</p>
   {separateAggregationOriginals&&<p>Attached aggregation originalFeatures are available in Original observed records and its unchanged full export.</p>}
   <nav aria-label="Original metadata path"><button onClick={()=>change({path:[],page:0,keyPage:0,message:null})}>Metadata root</button><button disabled={!path.length} onClick={()=>change({path:path.slice(0,-1),page:0,keyPage:0,message:null})}>Parent metadata value</button><span>{path.length} levels; {path.length>8?'last 8 shown, every ancestor remains reachable through Parent.':'all ancestors shown.'}</span>{path.slice(-8).map((entry,offset)=>{const index=Math.max(0,path.length-8)+offset;return <button key={index} onClick={()=>change({path:path.slice(0,index+1),page:0,keyPage:0,message:null})}>{short(entry.key)}</button>;})}</nav>
   {keyChunk&&<section aria-label="Full original field name"><p>Original field name: {keyChunk.length} code units.</p><pre tabIndex={0} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:160,overflow:'auto'}}>{keyChunk.value}</pre><button disabled={keyChunk.page===0} onClick={()=>{if(keyChunk.page>0)change({keyPage:keyChunk.page-1});}}>Previous field-name chunk</button><button disabled={keyChunk.page>=keyChunk.pages-1} onClick={()=>{if(keyChunk.page<keyChunk.pages-1)change({keyPage:keyChunk.page+1});}}>Next field-name chunk</button></section>}
   <p role="status">Type: {view.type}. {scalar?`${length} code units.`:view.error?'':`${length} original ${view.type==='array'?'array occurrences':'own fields'}.`} Page {at+1} of {pages}.</p>
   {view.error?<p role="status">{view.error}</p>:scalar?<pre tabIndex={0} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:300,overflow:'auto'}}>{chunk.value}</pre>:<ol start={at*PAGE+1}>{Array.from({length:Math.min(PAGE,Math.max(0,length-at*PAGE))},(_,offset)=>{
    const index=at*PAGE+offset,key=view.type==='array'?String(index):view.keys[index],descriptor=own(node,key),kind=!descriptor?'missing occurrence':Object.hasOwn(descriptor,'value')?typeOf(descriptor.value):'accessor unavailable';
    return <li key={index} data-original-metadata-index={index}><button onClick={()=>descend(key)}>Inspect {short(key)}</button><span> · {kind}</span></li>;
   })}</ol>}
   <div role="group" aria-label="Original metadata pages"><button disabled={at===0} onClick={()=>change({page:0})}>First metadata page</button><button disabled={at===0} onClick={()=>change({page:at-1})}>Previous metadata page</button><button disabled={at>=pages-1} onClick={()=>change({page:at+1})}>Next metadata page</button><button disabled={at>=pages-1} onClick={()=>change({page:pages-1})}>Last metadata page</button></div>
   {navigation.message&&<p role="status">{navigation.message}</p>}
  </>}
 </details>;
}
