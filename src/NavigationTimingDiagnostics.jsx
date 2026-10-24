import React,{useState} from 'react';
import {download} from './api.js';
export default function NavigationTimingDiagnostics({timing}){
 const [reading,setReading]=useState(null),value=reading?.owner===timing?reading.value:null;
 const read=()=>timing?.snapshot()??{status:'unavailable'};
 return <details><summary>Local loading diagnostics</summary>
  <p>Accepted zoom and pan samples for this session. Missing stages are not recorded. Snapshot availability and recording ended do not confirm data completeness, drawing, picking, frame completion or a performance pass.</p>
  <p>Exports retain interval lengths, source/cache categories and relative times, without sequence, coordinates, account/workspace IDs, URLs or input text.</p>
  <button type="button" onClick={()=>setReading({owner:timing,value:read()})}>Update local samples</button>
  <button type="button" onClick={()=>{const current=read();if(current.status==='ready')download('biolens-loading-diagnostics.json',JSON.stringify(current,null,2),'application/json');else setReading({owner:timing,value:current});}}>Export local diagnostics (JSON)</button>
  {value?.status==='unavailable'&&<p role="status">Local samples are unavailable for the current session.</p>}
  {value&&<pre tabIndex={0} aria-label="Local loading diagnostic samples" style={{maxHeight:240,overflow:'auto',whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(value,null,2)}</pre>}
 </details>;
}
