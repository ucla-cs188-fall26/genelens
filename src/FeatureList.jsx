import {evidenceOverlaps} from '../shared/evidence-boundary.js';
import {humanSequenceTarget} from '../shared/human-sequence-target.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import React, { useCallback,useId,useMemo,useState,useSyncExternalStore,useRef,useLayoutEffect } from "react";
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {bindSelectedEvidenceRecord} from '../shared/evidence-selected-source.js';

export function FeatureList({ data, view, onSelect }) {
  const [filter, setFilter] = useState(""), [page, setPage] = useState(0);
  const intent=useRef({}),latestFilter=useRef(''),[navigationIntent,setNavigationIntent]=useState(intent.current);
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
  const records=loaded.filter(({record:f})=>evidenceOverlaps(f,view.center-view.span/2,view.center+view.span/2)&&`${f.name} ${f.track}`.toLowerCase().includes(filter.toLowerCase()));
  const pageCount=Math.max(1,Math.ceil(records.length/50)),currentPage=Math.min(page,pageCount-1);
  const pageOwner=useMemo(()=>({}),[data,view.center,view.span,filter,currentPage,navigationIntent]),committedPageOwner=useRef(null);
  useLayoutEffect(()=>{committedPageOwner.current=pageOwner;return()=>{if(committedPageOwner.current===pageOwner)committedPageOwner.current=null;};},[pageOwner]);
  // Clamp immediately for this render and retain the correction so later growth
  // cannot revive an out-of-range page from a previous source or viewport.
  useLayoutEffect(()=>{if(page!==currentPage)setPage(currentPage);},[page,currentPage]);
  const current=()=>committedPageOwner.current===pageOwner&&intent.current===navigationIntent;
  const retireIntent=()=>{const next={};intent.current=next;setNavigationIntent(next);};
  const changePage=next=>{if(!current()||!Number.isSafeInteger(next)||next<0||next>=pageCount||next===currentPage)return;retireIntent();setPage(next);};
  const changeFilter=next=>{if(committedPageOwner.current!==pageOwner||typeof next!=='string'||next===latestFilter.current)return;latestFilter.current=next;retireIntent();setFilter(next);setPage(0);};
  function selectRecord(record,track,gates,zoom){
    if(!current()||!gates.every(automaticGateCurrent)||!current())return false;
    const selected=bindSelectedEvidenceRecord(record,track);
    if(!current()||!gates.every(automaticGateCurrent)||!current())return false;
    return onSelect(selected,{zoom});
  }
  return <section className="feature-list" aria-label="Accessible genomic features"><input aria-label="Find evidence record" placeholder="Filter loaded evidence" value={filter} onChange={e=>changeFilter(e.target.value)}/><p>{records.length} loaded records in view. Page {currentPage + 1}. Loaded records include layers hidden from the workspace.</p>
    <ul>{records.slice(currentPage*50,currentPage*50+50).map(({record:f,track,key,gates},index)=>{
      const target=humanSequenceTarget(f.start,f.end),targetLabel=target?.label||'Coordinates unavailable',current=gates.every(automaticGateCurrent),hidden=data?.overlays?.[track.kind]===false||data?.overlays?.[track.id]===false,reasonId=`${reasonPrefix}-${currentPage}-${index}`,contextId=`${reasonId}-source`,describedBy=current?contextId:`${contextId} ${reasonId}`;
      return <li key={key}><button disabled={!current} aria-describedby={describedBy} onClick={event=>!secondaryPointerActivation(event)&&selectRecord(f,track,gates,framingActivation(event))}>{f.name||f.kind} · {targetLabel}{f.value!=null?` · ${f.value}`:""}</button><button disabled={!current} aria-label={`Frame ${f.name||f.kind||"record"} · ${targetLabel} · ${track.label||track.id} · record ${currentPage*50+index+1}`} aria-describedby={describedBy} onClick={()=>selectRecord(f,track,gates,true)}>Frame</button><details><summary>Native record coordinates</summary><p>Zero-based, end-exclusive [{String(f.start)}, {String(f.end)}).</p></details><span id={contextId}> · {track.label||track.id}{track.source?` · ${track.source}`:''} · {!data?.overlays?'Layer visibility unavailable':hidden?'Layer hidden':'Layer shown'}</span>{gates.length>0&&<span> · Automatic projection {current?'current':'no longer current'}</span>}{!current&&<><p id={reasonId}>This automatic projection is no longer current. Selection is unavailable; retained record details remain readable.</p><details><summary>Retained record details</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(f,null,2)}</pre></details></>}</li>;
    })}</ul>
    <button disabled={currentPage === 0} onClick={() => changePage(currentPage-1)}>Previous records</button><button disabled={currentPage>=pageCount-1} onClick={() => changePage(currentPage+1)}>Next records</button>
  </section>;
}
