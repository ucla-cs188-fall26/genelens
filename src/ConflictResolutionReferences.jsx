import React,{useInsertionEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {download} from './api.js';
const noop=()=>()=>{},zero=()=>0;
/** Original metadata only; this surface has no scientific dispatch or retry. */
export default function ConflictResolutionReferences({references,onReadStatus}){
 useSyncExternalStore(references?.subscribe??noop,references?.getSnapshot??zero,references?.getSnapshot??zero);
 const committed=useRef(null),flight=useRef(null),[notice,setNotice]=useState(null),[reading,setReading]=useState(null);
 useInsertionEffect(()=>{committed.current=references;return()=>{if(committed.current===references)committed.current=null;};},[references]);
 useLayoutEffect(()=>{setNotice(value=>value?.owner===references?value:null);setReading(value=>value?.owner===references?value:null);if(flight.current?.owner!==references)flight.current=null;},[references]);
 function current(){try{return !!references&&committed.current===references&&(references.isReadable?.()??references.isCurrent())===true&&committed.current===references;}catch{return false;}}
 async function read(){if(flight.current?.owner===references||typeof onReadStatus!=='function')return;const request={owner:references};flight.current=request;try{if(!current())return;setReading(request);await onReadStatus();if(current())setNotice({owner:references,text:'Saved status was read. Originals without exact acknowledgment remain unconfirmed.'});}catch{if(current())setNotice({owner:references,text:'Saved resolution status could not be read. Original references remain retained.'});}finally{if(flight.current===request){flight.current=null;setReading(value=>value===request?null:value);}}}
 function exportOriginal(){if(!current())return;const result=references.exportOriginal();if(!current())return;if(result.status==='ready')download('biolens-original-conflict-resolution-references.json',result.text,'application/json');else setNotice({owner:references,text:'The exact original reference is unavailable for export. No stored original was changed.'});}
 if(!references)return null;let parsed;try{parsed=references.readAll();}catch{parsed={status:'unavailable'};}
 if(parsed.status==='absent'||parsed.status==='known'&&parsed.record.originals.length===0)return null;
 const originals=parsed.status==='known'?parsed.record.originals:[],busy=reading?.owner===references;
 return <section aria-label="Original conflict resolution references"><h3>Original conflict resolution references</h3>
  <p>These local original outcomes are unconfirmed. Closing or restarting does not prove a request was never sent. These references do not authorize a new request.</p>
  {parsed.status!=='known'?<p role="status">Original references are unavailable or unrecognized. They were not removed or replaced; export the original if available.</p>:<><p>Live workspace {parsed.record.identity.workspaceId}  -  account {parsed.record.identity.userId}. These references are separate from a historical snapshot.</p><ul>{originals.map(reference=><li key={reference.conflictId}>{reference.resolution==='apply-reviewed'?'Apply reviewed proposal':'Keep current DNA'}  -  original conflict {reference.conflictId}  -  request revision {reference.requestRevision}  -  working interval [{reference.start}, {reference.end})  -  outcome unconfirmed.</li>)}</ul></>}
  <button disabled={busy||typeof onReadStatus!=='function'} onClick={read}>{busy?'Reading saved resolution status':'Read saved resolution status'}</button><button onClick={exportOriginal}>Export original resolution references</button>
  {notice?.owner===references&&<p role="status">{notice.text}</p>}
 </section>;
}
