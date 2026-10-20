import React, { useCallback,useId,useMemo,useState,useSyncExternalStore } from "react";
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';

export function FeatureList({ data, view, onSelect }) {
  const [filter, setFilter] = useState(""), [page, setPage] = useState(0);
  const reasonPrefix=useId();
  const loaded=useMemo(()=>(data?.tracks||[]).flatMap((track,trackIndex)=>(track.features||[]).map((feature,featureIndex)=>({
    record:{...feature,kind:track.kind,track:track.id,provenance:feature.provenance||track.provenance},track,
    key:JSON.stringify([track.id,trackIndex,feature.id??null,featureIndex]),
    gates:[...new Set([track[AUTOMATIC_PRESENTATION_GATE],feature[AUTOMATIC_PRESENTATION_GATE]].filter(Boolean))],
  }))),[data?.tracks]);
  const gates=useMemo(()=>[...new Set(loaded.flatMap(item=>item.gates))],[loaded]);
  const subscribe=useCallback(listener=>{
    const disposers=[];
    try{for(const gate of gates)disposers.push(gate.subscribe(listener));}
    catch(error){for(const dispose of disposers)dispose?.();throw error;}
    return()=>{for(const dispose of disposers)dispose?.();};
  },[gates]);
  const readGates=useCallback(()=>gates.map(gate=>automaticGateCurrent(gate)?'1':'0').join(''),[gates]);
  useSyncExternalStore(subscribe,readGates,readGates);
  const records=loaded.filter(({record:f})=>f.end>view.center-view.span/2&&f.start<view.center+view.span/2&&`${f.name} ${f.track}`.toLowerCase().includes(filter.toLowerCase()));
  return <section className="feature-list" aria-label="Accessible genomic features"><input aria-label="Find evidence record" placeholder="Filter loaded evidence" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); }}/><p>{records.length} loaded records in view. Page {page + 1}. Loaded records include layers hidden from the workspace.</p>
    <ul>{records.slice(page*50,page*50+50).map(({record:f,track,key,gates},index)=>{
      const current=gates.every(automaticGateCurrent),hidden=data?.overlays?.[track.kind]===false||data?.overlays?.[track.id]===false,reasonId=`${reasonPrefix}-${page}-${index}`;
      return <li key={key}><button disabled={!current} aria-describedby={!current?reasonId:undefined} onClick={event=>{if(gates.every(automaticGateCurrent))onSelect(f,{zoom:event?.ctrlKey===true});}}>{f.name||f.kind} · {f.start+1}–{f.end}{f.value!=null?` · ${f.value}`:""}</button><span> · {track.label||track.id}{track.source?` · ${track.source}`:''} · {!data?.overlays?'Layer visibility unavailable':hidden?'Layer hidden':'Layer shown'}</span>{gates.length>0&&<span> · Automatic projection {current?'current':'no longer current'}</span>}{!current&&<><p id={reasonId}>This automatic projection is no longer current. Selection is unavailable; retained record details remain readable.</p><details><summary>Retained record details</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(f,null,2)}</pre></details></>}</li>;
    })}</ul>
    <button disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous records</button><button disabled={(page + 1) * 50 >= records.length} onClick={() => setPage(p => p + 1)}>Next records</button>
  </section>;
}
