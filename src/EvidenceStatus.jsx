import React,{useState} from 'react';
import {isSignalTrack} from './track-projection.js';
function ScaleControl({track,onScale}){
  const [minimum,setMinimum]=useState(track.scaleLock?.[0]??-1),[maximum,setMaximum]=useState(track.scaleLock?.[1]??1);
  const valid=Number.isFinite(Number(minimum))&&Number.isFinite(Number(maximum))&&Number(minimum)<=0&&Number(maximum)>=0&&Number(maximum)>Number(minimum);
  return <fieldset><legend>Signal scale · {track.scaleLock?'locked':'automatic'}</legend>
    <label>Minimum <input aria-label={`${track.id} scale minimum`} type="number" value={minimum} onChange={e=>setMinimum(e.target.value)}/></label>
    <label>Maximum <input aria-label={`${track.id} scale maximum`} type="number" value={maximum} onChange={e=>setMaximum(e.target.value)}/></label>
    <button disabled={!valid} onClick={()=>onScale([Number(minimum),Number(maximum)])}>Lock scale</button>
    <button onClick={()=>onScale(null)}>Automatic scale</button>
    <small>Zero remains the baseline. Values beyond the locked range are clipped visually, not changed.</small>
  </fieldset>;
}
export default function EvidenceStatus({tracks,onRetry,onScale}){
  return <details><summary>Evidence sources and coverage ({tracks.length})</summary>
    <button onClick={onRetry}>Retry enabled evidence</button>
    {tracks.map(track=><details key={track.id}><summary>{track.label||track.id} · {track.status||'complete'}{track.truncated?' · partial':''}</summary>
      <p>{track.source||'Source unspecified'} · {track.type||'Schema unspecified'} · Units: {track.units||track.metadata?.units||'unspecified'}</p>
      {track.fetchedAt&&<small>Retrieved {track.fetchedAt}; displayed {track.displayedAt||track.fetchedAt}</small>}
      {(track.error||track.viewportCoverage?.partial)&&<p role="status">{track.error||'Only the central 1 Mb is loaded at this scale; zoom in to evaluate the remaining interval.'}</p>}
      {isSignalTrack(track)&&onScale&&<ScaleControl track={track} onScale={scale=>onScale(track,scale)}/>}
      <details><summary>Source metadata and completeness</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({...track,features:undefined},null,2)}</pre></details>
    </details>)}
  </details>;
}
