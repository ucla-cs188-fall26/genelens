import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {isSignalTrack} from './track-projection.js';
import {signalScaleGroups,validateSharedSignalScale} from '../shared/shared-signal-scale.js';
import {evidenceDisplayStatus} from '../shared/evidence-display-status.js';
import {compactEmptyQueryMessage} from '../shared/compact-query-presentation.js';
import {readSelectedEvidenceDependencyState} from '../shared/selected-evidence-dependency-state.js';
import {SettingsControl,useSettingsDisclosure} from './settings-destination-context.js';
import {prepareEvidenceScaleSettings,evidenceScaleRowsForTrack,evidenceScaleSourcePresentationKey,prepareEvidenceSharedScaleSettings,evidenceSharedScaleRowsForGroup,evidenceSharedScalePresentationKey} from '../shared/evidence-scale-settings.js';
function ScaleSetting({row,ready,children}){return row?<SettingsControl id={row.id} ready={ready} unavailableReason="Enter a finite increasing scale containing zero before using Lock scale.">{children}</SettingsControl>:children;}
export function ScaleControl({track,onScale,readOnly=false,settingsRows=[],settingsReady=true}){
  const [minimum,setMinimum]=useState(track.scaleLock?.[0]??-1),[maximum,setMaximum]=useState(track.scaleLock?.[1]??1);
  const [pending,setPending]=useState(false),[error,setError]=useState('');
  const inFlight=useRef(false),mounted=useRef(true),authority=useRef(null);
  useLayoutEffect(()=>{authority.current=readOnly?null:onScale;},[onScale,readOnly]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{setMinimum(track.scaleLock?.[0]??-1);setMaximum(track.scaleLock?.[1]??1);},[track.id,track.scaleLock?.[0],track.scaleLock?.[1]]);
  const valid=String(minimum).trim()!==''&&String(maximum).trim()!==''&&Number.isFinite(Number(minimum))&&Number.isFinite(Number(maximum))&&Number(minimum)<=0&&Number(maximum)>=0&&Number(maximum)>Number(minimum);
  const setting=Object.fromEntries(settingsRows.map(row=>[row.control,row])),ready=settingsReady&&!pending;
  async function apply(scale){
    if(inFlight.current||typeof authority.current!=='function'||(scale!==null&&!valid))return;
    inFlight.current=true;setPending(true);setError('');
    try{await authority.current(scale);}catch(failure){if(mounted.current)setError(failure?.message||String(failure));}
    finally{inFlight.current=false;if(mounted.current)setPending(false);}
  }
  return <fieldset><legend>Signal scale · {track.scaleLock?'locked':'automatic'}</legend>
    <label>Minimum <ScaleSetting row={setting.minimum} ready={ready}><input disabled={readOnly||pending} aria-label={`${track.id} scale minimum`} type="number" value={minimum} onChange={e=>setMinimum(e.target.value)}/></ScaleSetting></label>
    <label>Maximum <ScaleSetting row={setting.maximum} ready={ready}><input disabled={readOnly||pending} aria-label={`${track.id} scale maximum`} type="number" value={maximum} onChange={e=>setMaximum(e.target.value)}/></ScaleSetting></label>
    <ScaleSetting row={setting.lock} ready={ready}><button disabled={readOnly||pending||!valid} onClick={()=>apply([Number(minimum),Number(maximum)])}>Lock scale</button></ScaleSetting>
    <ScaleSetting row={setting.automatic} ready={ready}><button disabled={readOnly||pending} onClick={()=>apply(null)}>Automatic scale</button></ScaleSetting>
    {pending&&<p role="status">Saving signal scale…</p>}
    {error&&<p role="alert">{error}</p>}
    <small>Zero remains the baseline. Values beyond the locked range are clipped visually, not changed.</small>
  </fieldset>;
}
function SharedScaleSetting({row,ready,children}){return row?<SettingsControl id={row.id} ready={ready} unavailableReason="Select at least two distinct tracks with identical declared units, and enter a finite increasing range containing zero before locking them together.">{children}</SettingsControl>:children;}
export function SharedScaleControl({group,onSharedScale,settingsRows=[],settingsReady=true}){
  const [selected,setSelected]=useState([]),[minimum,setMinimum]=useState('-1'),[maximum,setMaximum]=useState('1'),[error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const inFlight=useRef(false),mounted=useRef(true),authority=useRef(null);
  useLayoutEffect(()=>{authority.current=onSharedScale;},[onSharedScale]);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const chosen=group.tracks.filter(track=>selected.includes(track.id));
  const locks=JSON.stringify(chosen.map(track=>track.scaleLock??null));
  const setting=Object.fromEntries(settingsRows.filter(row=>row.control!=='select').map(row=>[row.control,row])),ready=settingsReady&&!pending;
  useEffect(()=>{if(chosen.length&&chosen.every(track=>JSON.stringify(track.scaleLock??null)===JSON.stringify(chosen[0].scaleLock??null))){setMinimum(chosen[0].scaleLock?.[0]??-1);setMaximum(chosen[0].scaleLock?.[1]??1);}},[locks]);
  async function apply(scale){
    if(inFlight.current||typeof authority.current!=='function')return;
    // Capture exactly the chosen input before an async save can update tracks.
    const snapshot=chosen.map(track=>({...track})),scaleSnapshot=scale===null?null:[...scale];
    try{validateSharedSignalScale(snapshot,scaleSnapshot);}catch(failure){setError(failure?.message||String(failure));return;}
    inFlight.current=true;setPending(true);setError('');
    try{await authority.current(snapshot,scaleSnapshot);}catch(failure){if(mounted.current)setError(failure?.message||String(failure));}
    finally{inFlight.current=false;if(mounted.current)setPending(false);}
  }
  return <fieldset><legend>Shared signal scale · {group.units}</legend>
    <p>Select comparable tracks explicitly. Matching units enable a shared axis, not a claim that assays or normalization are equivalent.</p>
    {group.tracks.map(track=><label key={track.id}><SharedScaleSetting row={settingsRows.find(row=>row.control==='select'&&row.track.id===track.id)} ready={ready}><input disabled={pending} type="checkbox" checked={selected.includes(track.id)} onChange={event=>setSelected(previous=>event.target.checked?[...previous,track.id]:previous.filter(id=>id!==track.id))}/></SharedScaleSetting>{track.label||track.id}</label>)}
    <label>Shared minimum <SharedScaleSetting row={setting.minimum} ready={ready}><input disabled={pending} type="number" value={minimum} onChange={event=>setMinimum(event.target.value)}/></SharedScaleSetting></label>
    <label>Shared maximum <SharedScaleSetting row={setting.maximum} ready={ready}><input disabled={pending} type="number" value={maximum} onChange={event=>setMaximum(event.target.value)}/></SharedScaleSetting></label>
    <SharedScaleSetting row={setting.lock} ready={ready}><button disabled={pending||chosen.length<2||minimum===''||maximum===''} onClick={()=>apply([Number(minimum),Number(maximum)])}>Lock selected tracks together</button></SharedScaleSetting>
    <SharedScaleSetting row={setting.automatic} ready={ready}><button disabled={pending||chosen.length<2} onClick={()=>apply(null)}>Reset selected tracks to automatic</button></SharedScaleSetting>
    {pending&&<p role="status">Saving shared signal scales…</p>}
    {error&&<p role="alert">{error}</p>}
  </fieldset>;
}
// Only bounded source identity metadata participates in presentation ownership.
// Never serialize the source itself merely to decide whether to inspect it.
function disclosureSourceIdentity(track){
  const text=value=>typeof value==='string'?value.slice(0,1024):null;
  return JSON.stringify([track.id,track.source,track.sourceVersion,track.assembly,track.contig,track.chrom,track.hubUrl,track.importDataset?.id,track.vcfDataset?.sourceSha256,track.vcfDataset?.parserVersion,track.vcfDataset?.context?.workspaceId,track.vcfDataset?.context?.textHash].map(text));
}
function EvidenceJsonDisclosure({label,track,records=false,active}){
  const [open,setOpen]=useState(false);
  const value=useMemo(()=>active&&open?JSON.stringify(records?track.features.slice(0,100).map(feature=>({id:feature.id,anchor:feature.anchor,measurement:feature.measurement,original:feature.details})):{...track,features:undefined},null,2):null,[active,open,track,records]);
  return <details onToggle={event=>{if(event.target===event.currentTarget)setOpen(event.currentTarget.open);}}><summary>{label}</summary>{value!==null&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{value}</pre>}</details>;
}
function EvidenceSourceStatus({track,active,onRetry,onCancel,onScale,scaleSettingsCatalog}){
  const [open,setOpen]=useState(false);
  const selectedState=readSelectedEvidenceDependencyState(track.dependencyState,track),selectedFailure=['failed','refused'].includes(selectedState?.status)?selectedState:null;
  const retrySource=()=>{if(selectedFailure&&readSelectedEvidenceDependencyState(track.dependencyState,track)!==selectedFailure)return;onRetry(track.id);};
  const settingsRows=useMemo(()=>evidenceScaleRowsForTrack(scaleSettingsCatalog,track),[scaleSettingsCatalog,track]);
  useSettingsDisclosure({ids:settingsRows.map(row=>row.id),open,onOpen:()=>setOpen(true)});
  return <details open={open} onToggle={event=>{if(event.target===event.currentTarget)setOpen(event.currentTarget.open);}}><summary>{track.label||track.id} · {evidenceDisplayStatus(track)}</summary>
      <p>{track.source||'Source unspecified'} · {track.type||'Schema unspecified'} · Units: {track.units||track.metadata?.units||'unspecified'}</p>
      {compactEmptyQueryMessage(track)&&<p role="status">{compactEmptyQueryMessage(track)}</p>}
      {track.fetchedAt&&<small>Retrieved {track.fetchedAt}; displayed {track.displayedAt||track.fetchedAt}</small>}
      {(track.error||track.viewportCoverage?.partial)&&<p role="status">{track.error||track.completeness?.limitation||'Some viewport tiles are unavailable; missing observations are not evidence of absence.'}</p>}
      {track.retrievalMessage&&<p role="status">{track.retrievalMessage}</p>}
      {selectedFailure&&<p role="status">{selectedFailure.status==='refused'?'Extra loading for this selected source cannot fit the current capacity. Regular retrieval and loaded observations remain available. Retrying unchanged will not increase capacity.':'Extra loading for this selected source failed. Regular retrieval and loaded observations remain available. Retry this source restarts its regular retrieval too.'}</p>}
      {track.resourceState?.status==='refused'&&<p role="status">Retrieval is paused because this request cannot fit the current resource policy. Waiting or retrying unchanged will not increase capacity. Existing observations remain available; disable the source to release its loaded evidence.</p>}
      {track.resourceState?.status==='refused'&&onRetry&&<button onClick={retrySource}>Retry resource request for {track.label||track.id}</button>}
      {onCancel&&track.status!=='cancelled'&&<button onClick={()=>onCancel(track.id)}>Stop retrieval for {track.label||track.id}</button>}
      {track.status==='cancelled'&&<button onClick={retrySource}>Resume retrieval for {track.label||track.id}</button>}
      {['failed','partial'].includes(track.status)&&<button onClick={retrySource}>Retry this source</button>}
      {track.summary&&<details><summary>Observed density summary ({track.completeness?.returned??track.features.length} records{track.completeness?.complete?'':track.completeness?.countsAreLowerBounds?'; lower bound':'; inconsistent coverage'})</summary>
        <p>{track.summary.method}. Unobserved bases are gaps, not zero-valued measurements. Counts include distinct overlapping source records.</p>
        <table><thead><tr><th>Reference interval (0-based)</th><th>Records</th><th>Observed bases</th><th>Value</th><th>Range</th></tr></thead><tbody>{track.summary.bins.map(bin=><tr key={bin.start}><td>{bin.start}–{bin.end}</td><td>{bin.recordCount}</td><td>{bin.coveredBases} / {bin.end-bin.start}</td><td>{bin.value===null?'unavailable':bin.value}</td><td>{bin.minimum??'—'} to {bin.maximum??'—'}</td></tr>)}</tbody></table>
      </details>}
      {track.completeness?.tiles&&<details><summary>Tile coverage and recovery</summary><ul>{track.completeness.tiles.map(tile=><li key={tile.start}>{tile.start}–{tile.end}: {tile.status}{tile.error?` — ${tile.error}`:''}</li>)}</ul></details>}
      {!!track.features?.length&&<EvidenceJsonDisclosure label="Original source record inspector (first 100; zoom to inspect others)" track={track} records active={active&&open}/>}
      {isSignalTrack(track)&&onScale&&<ScaleControl track={track} onScale={scale=>onScale(track,scale)} settingsRows={settingsRows} settingsReady={active&&open}/>}
      <EvidenceJsonDisclosure label="Source metadata and completeness" track={track} active={active&&open}/>
    </details>;
}
export default function EvidenceStatus({tracks,onRetry,onCancel,onScale,onSharedScale,readOnly=false,scaleSettingsCatalog}){
  const [open,setOpen]=useState(false);
  const [sharedOpen,setSharedOpen]=useState(false);
  const settingsRows=useMemo(()=>scaleSettingsCatalog?prepareEvidenceScaleSettings(scaleSettingsCatalog):[],[scaleSettingsCatalog]);
  const sharedSettingsRows=useMemo(()=>scaleSettingsCatalog?prepareEvidenceSharedScaleSettings(scaleSettingsCatalog):[],[scaleSettingsCatalog]);
  useSettingsDisclosure({ids:[...settingsRows,...sharedSettingsRows].map(row=>row.id),open,onOpen:()=>setOpen(true)});
  useSettingsDisclosure({ids:sharedSettingsRows.map(row=>row.id),open:sharedOpen,onOpen:()=>setSharedOpen(true)});
  if(readOnly){onScale=undefined;onSharedScale=undefined;}
  return <details open={open} onToggle={event=>{if(event.target===event.currentTarget)setOpen(event.currentTarget.open);}}><summary>Evidence sources and coverage ({tracks.length})</summary>
    {readOnly&&tracks.some(isSignalTrack)&&<p role="status">Signal scales are read-only in this workspace. Create an editable copy to change individual or shared scale locks; evidence inspection and retrieval remain available.</p>}
    <button onClick={onRetry}>Retry enabled evidence</button>
    {onCancel&&<><button onClick={()=>onCancel()}>Stop evidence retrieval</button><small>Stops this view's pending retrieval and further publication, not shared server work already issued. Enabled sources and loaded evidence remain. Retry resumes retrieval.</small></>}
    {onSharedScale&&<details open={sharedOpen} onToggle={event=>{if(event.target===event.currentTarget)setSharedOpen(event.currentTarget.open);}}><summary>Shared scales for comparable signal tracks</summary><p>Only identical declared units are grouped. Unknown or arbitrary units never establish comparability.</p>{signalScaleGroups(tracks.filter(isSignalTrack)).map(group=><SharedScaleControl key={evidenceSharedScalePresentationKey(scaleSettingsCatalog,group)||group.units} group={group} onSharedScale={onSharedScale} settingsRows={evidenceSharedScaleRowsForGroup(scaleSettingsCatalog,group)} settingsReady={open&&sharedOpen}/>)}</details>}
    {tracks.map(track=><EvidenceSourceStatus key={evidenceScaleSourcePresentationKey(scaleSettingsCatalog,track)||disclosureSourceIdentity(track)} track={track} active={open} onRetry={onRetry} onCancel={onCancel} onScale={onScale} scaleSettingsCatalog={scaleSettingsCatalog}/>)}
  </details>;
}
