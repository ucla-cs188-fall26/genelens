import React,{useEffect,useId,useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {api} from './api.js';
import {evidencePresets,resolveEvidencePreset} from '../shared/evidence-presets.js';
import {useWorkspaceField} from './use-workspace-field.js';
import ToolDraftStatus from './ToolDraftStatus.jsx';
import {sameEvidenceSource} from '../shared/evidence-source-identity.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

export default function TrackCatalog({workspaceId,genome,enabledTracks=[],onAdd,readOnly=false,mutationsAllowed=true,isOwnerCurrent}) {
  const actorEpoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  const [preferences,setPreferences]=useWorkspaceField(workspaceId,'source-catalog:'+genome,'input',{hub:'',source:'',preset:'core',sample:''});
  const {hub='',source='',preset='core',sample=''}=preferences;
  const setHub=hub=>setPreferences(previous=>({...previous,hub})),setSource=source=>setPreferences(previous=>({...previous,source}));
  const setPreset=preset=>setPreferences(previous=>({...previous,preset})),setSample=sample=>setPreferences(previous=>({...previous,sample}));
  const [catalog,setCatalog]=useState([]),[status,setStatus]=useState('loading'),[error,setError]=useState('');
  const [filter,setFilter]=useState(''),[limit,setLimit]=useState(100),[schema,setSchema]=useState(null),[adding,setAdding]=useState(false);
  const [reload,setReload]=useState(0);
  const owner=useMemo(()=>({}),[workspaceId,genome,source,reload,actorEpoch]),committed=useRef(null);
  const dispatchOwner=useMemo(()=>({}),[owner,readOnly,mutationsAllowed]),dispatch=useRef(null),pendingAdd=useRef(null),availabilityId=useId();
  const epoch=useRef(0),schemaRequest=useRef(0);
  useInsertionEffect(()=>{
    const record={owner,isOwnerCurrent,onAdd,dispatchOwner};committed.current=record;dispatch.current=dispatchOwner;
    return()=>{if(committed.current===record)committed.current=null;if(dispatch.current===dispatchOwner)dispatch.current=null;};
  },[owner,dispatchOwner,isOwnerCurrent,onAdd]);
  const current=()=>{
    const record=committed.current;
    if(record?.owner!==owner||!workspaceFieldStore.actorAvailable()||workspaceFieldStore.actorVersion()!==actorEpoch)return false;
    try{return record.isOwnerCurrent===undefined||record.isOwnerCurrent()===true;}catch{return false;}
  };
  const canAdd=()=>current()&&dispatch.current===dispatchOwner&&!readOnly&&mutationsAllowed===true;
  useLayoutEffect(()=>{pendingAdd.current=null;setAdding(false);},[dispatchOwner]);
  useEffect(()=>{
    const id=++epoch.current;setCatalog([]);setSchema(null);setStatus('loading');setError('');
    if(!current())return;
    api('/genome/'+encodeURIComponent(genome)+'/tracks?'+new URLSearchParams(source?{hubUrl:source}:{})).then(data=>{
      if(id!==epoch.current||!current())return;if(!Array.isArray(data))throw new Error('Invalid source catalog.');setCatalog(data);setStatus('ready');
    }).catch(error=>{if(id===epoch.current&&current()){setStatus('failed');setError(error.message);}});
    return()=>{epoch.current++;};
  },[owner]);
  const filtered=catalog.filter(track=>(track.id+' '+track.label+' '+track.description).toLowerCase().includes(filter.toLowerCase()));
  const resolved=resolveEvidencePreset(catalog,{preset,sample:sample||null,pinnedTracks:enabledTracks.filter(track=>track.pinned)});
  async function add(tracks){
    if(!canAdd()||pendingAdd.current)return;
    const attempt={owner:dispatchOwner};pendingAdd.current=attempt;
    setAdding(true);setError('');
    try{for(const track of tracks){if(!canAdd()||pendingAdd.current!==attempt)return;await committed.current.onAdd({catalogSelection:true,id:track.id,catalogId:track.id,assembly:genome,hubUrl:track.hubUrl,kind:track.kind|| (track.compatibility?.renderer==='gene'?'genes':track.compatibility?.renderer==='signal'?'signal':'custom')});}}
    catch(error){if(canAdd()&&pendingAdd.current===attempt)setError(error.message);}finally{if(canAdd()&&pendingAdd.current===attempt){pendingAdd.current=null;setAdding(false);}}
  }
  async function inspect(track){
    if(!current())return;
    const id=epoch.current,request=++schemaRequest.current;setSchema({label:track.label,status:'loading'});
    try{const data=await api('/genome/'+encodeURIComponent(genome)+'/schema?'+new URLSearchParams({id:track.id,...(track.hubUrl?{hubUrl:track.hubUrl}:{})}));if(id===epoch.current&&request===schemaRequest.current&&current())setSchema({label:track.label,status:'ready',data});}
    catch(error){if(id===epoch.current&&request===schemaRequest.current&&current())setSchema({label:track.label,status:'failed',error:error.message});}
  }
  const availabilityReason=readOnly?'Return to live to add evidence sources. Catalog and schema inspection remain available.':!mutationsAllowed?'This project requires edit permission to add evidence sources. Use an editable copy; catalog and schema inspection remain available.':null;
  return <section aria-label="Evidence source catalog">
    <p>Assembly: {genome}. Sources remain selected while browsing. Source names alone do not establish tissue or measurement semantics.</p>
    <ToolDraftStatus workspaceId={workspaceId}/>
    {availabilityReason&&<p id={availabilityId} role="status">{availabilityReason}</p>}
    <form onSubmit={event=>{event.preventDefault();setSource(hub.trim());setReload(value=>value+1);}}><label>Public HTTPS UCSC hub URL (optional)<input type="url" value={hub} onChange={event=>setHub(event.target.value)} placeholder="https://…/hub.txt"/></label><button disabled={adding}>Load source catalog</button>{source&&<button type="button" onClick={()=>{setSource('');setHub('');}}>Use assembly catalog</button>}</form>
    <p role="status">Catalog {status} · {catalog.length} sources</p>{error&&<p role="alert">{error}</p>}
    <fieldset disabled={adding||status!=='ready'}><legend>Evidence preset</legend>
      <label>Task <select value={preset} onChange={event=>setPreset(event.target.value)}>{evidencePresets.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label>Explicit sample or tissue <input value={sample} onChange={event=>setSample(event.target.value)} placeholder="Required for sample-dependent evidence"/></label>
      <p>{resolved.status}: {resolved.reason||`${resolved.tracks.length} sources; existing enabled and pinned sources are preserved.`}</p>
      <button disabled={adding||readOnly||!mutationsAllowed||resolved.status!=='resolved'} aria-describedby={availabilityReason?availabilityId:undefined} onClick={()=>add(resolved.tracks.filter(track=>!enabledTracks.some(current=>current===track||sameEvidenceSource(current,track))))}>Add preset sources</button>
    </fieldset>
    <label>Filter tracks <input value={filter} onChange={event=>{setFilter(event.target.value);setLimit(100);}}/></label>
    <p>{filtered.length} matching sources; showing {Math.min(limit,filtered.length)}.</p>
    <div className="catalog-list">{filtered.slice(0,limit).map(track=><article key={track.id}>
      <strong>{track.label||track.id}</strong><small>{track.id} · {track.type} · {track.compatibility?.state||'unverified'}</small>
      <p>{track.description}</p>{track.compatibility?.failureReason&&<p>{track.compatibility.failureReason}</p>}
      <button disabled={adding||readOnly||!mutationsAllowed||track.compatibility?.state!=='available'} aria-describedby={availabilityReason?availabilityId:undefined} onClick={()=>add([track])}>Add {track.label||track.id}</button>
      <button onClick={()=>inspect(track)}>Inspect schema: {track.label||track.id}</button>
    </article>)}</div>
    {filtered.length>limit&&<button onClick={()=>setLimit(value=>value+100)}>Show next 100 sources</button>}
    {schema&&<details open><summary>{schema.label} schema · {schema.status}</summary>{schema.error?<p role="alert">{schema.error}</p>:<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:300,overflow:'auto'}}>{schema.data?JSON.stringify(schema.data,null,2):'Loading schema…'}</pre>}</details>}
  </section>;
}
