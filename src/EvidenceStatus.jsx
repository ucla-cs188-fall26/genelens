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
      {(track.error||track.viewportCoverage?.partial)&&<p role="status">{track.error||track.completeness?.limitation||'Some viewport tiles are unavailable; missing observations are not evidence of absence.'}</p>}
      {['failed','partial'].includes(track.status)&&<button onClick={()=>onRetry(track.id)}>Retry this source</button>}
      {track.summary&&<details><summary>Observed density summary ({track.completeness?.returned??track.features.length} records{track.completeness?.complete?'':track.completeness?.countsAreLowerBounds?'; lower bound':'; inconsistent coverage'})</summary>
        <p>{track.summary.method}. Unobserved bases are gaps, not zero-valued measurements. Counts include distinct overlapping source records.</p>
        <table><thead><tr><th>Reference interval (0-based)</th><th>Records</th><th>Observed bases</th><th>Value</th><th>Range</th></tr></thead><tbody>{track.summary.bins.map(bin=><tr key={bin.start}><td>{bin.start}–{bin.end}</td><td>{bin.recordCount}</td><td>{bin.coveredBases} / {bin.end-bin.start}</td><td>{bin.value===null?'unavailable':bin.value}</td><td>{bin.minimum??'—'} to {bin.maximum??'—'}</td></tr>)}</tbody></table>
      </details>}
      {track.completeness?.tiles&&<details><summary>Tile coverage and recovery</summary><ul>{track.completeness.tiles.map(tile=><li key={tile.start}>{tile.start}–{tile.end}: {tile.status}{tile.error?` — ${tile.error}`:''}</li>)}</ul></details>}
      {!!track.features?.length&&<details><summary>Original source record inspector (first 100; zoom to inspect others)</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(track.features.slice(0,100).map(feature=>({id:feature.id,anchor:feature.anchor,measurement:feature.measurement,original:feature.details})),null,2)}</pre></details>}
      {isSignalTrack(track)&&onScale&&<ScaleControl track={track} onScale={scale=>onScale(track,scale)}/>}
      <details><summary>Source metadata and completeness</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({...track,features:undefined},null,2)}</pre></details>
    </details>)}
  </details>;
}
