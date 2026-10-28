import {humanSequenceTarget} from '../shared/human-sequence-target.js';
import {secondaryPointerActivation,framingActivation,framingGestureLabel} from '../shared/platform-shortcuts.js';
﻿import React,{useId,useInsertionEffect,useMemo,useRef,useState} from 'react';
import {snapshotRecordIndex,snapshotRecordPage} from './snapshot-record-pages.js';

/** Read-only recorded occurrences; navigation remains in the original snapshot. */
export default function SnapshotRecordList({inspection,onSelect,presentationOwner}){
 const tracks=inspection.data.tracks,index=useMemo(()=>snapshotRecordIndex(tracks),[inspection,tracks]),scope=useMemo(()=>({}),[inspection,index,presentationOwner]),initial=useMemo(()=>({scope,ticket:{},open:false,page:0}),[scope]),[stored,setStored]=useState(null),choice=stored?.scope===scope?stored:initial,committed=useRef(null),intent=useRef(null),description=useId();
 useInsertionEffect(()=>{const captured={scope,choice,inspection,index,onSelect};committed.current=captured;if(intent.current?.scope!==scope)intent.current=choice;return()=>{if(committed.current===captured)committed.current=null;};});
 function current(){const captured=committed.current;return captured&&captured.scope===scope&&captured.inspection===inspection&&captured.index===index&&captured.choice.ticket===choice.ticket&&intent.current?.ticket===choice.ticket&&inspection.data.tracks===tracks;}
 function change(patch){if(!current())return;const next={...choice,...patch,ticket:{}};intent.current=next;setStored(next);}
 const last=Math.max(0,Math.ceil(index.count/100)-1),page=Math.max(0,Math.min(choice.page,last)),rows=choice.open?snapshotRecordPage(index,page):[];
 function inspect(row,zoom){
  if(!current()||!choice.open||tracks[row.entry.trackIndex]!==row.entry.track||row.entry.track.features!==row.entry.features||row.entry.features[row.offset]!==row.feature)return;
  const captured=committed.current;if(typeof captured.onSelect==='function')captured.onSelect(row.feature,{zoom});
 }
 return <details open={choice.open} onToggle={event=>{const open=event.currentTarget.open;if(open!==choice.open)change({open});}}>
  <summary>Original result records ({index.count})</summary>
  {choice.open&&<>
   <p id={description}>Recorded result occurrences in original track order. Inspect preserves the snapshot camera; Frame moves only this snapshot. Repeated records remain separate.</p>
   <p>Page {page+1} of {last+1} · {index.count?`${page*100+1}–${Math.min(index.count,(page+1)*100)} of ${index.count}`:'0 retained occurrences'}</p>
   <div><button disabled={page===0} onClick={()=>change({page:0})}>First result page</button><button disabled={page===0} onClick={()=>{if(page>0)change({page:page-1});}}>Previous result page</button><button disabled={page===last} onClick={()=>{if(page<last)change({page:page+1});}}>Next result page</button><button disabled={page===last} onClick={()=>change({page:last})}>Last result page</button></div>
   <ol start={page*100+1}>{rows.map(row=>{const feature=row.feature,target=humanSequenceTarget(feature.start,feature.end),canFrame=Number.isFinite(feature.start)&&Number.isFinite(feature.end)&&feature.end>=feature.start;return <li key={row.position}>
    <button aria-describedby={`${description} ${description}-${row.position}`} title={"Inspect original record; "+framingGestureLabel()+" to frame"} onClick={event=>!secondaryPointerActivation(event)&&inspect(row,framingActivation(event))}>{feature.name} · {target?.label||'Coordinates unavailable'} · {feature.strand}</button>
    <details><summary>Native original record coordinates</summary><p>Zero-based, end-exclusive [{String(feature.start)}, {String(feature.end)}).</p></details><span id={`${description}-${row.position}`}>Source track {row.entry.track.name||row.entry.track.id||'identity unavailable'} · original occurrence {row.position+1}.</span>
    <button aria-label={`Frame original record ${row.position+1}`} aria-describedby={`${description} ${description}-${row.position}`} disabled={!canFrame} onClick={()=>{if(canFrame)inspect(row,true);}}>Frame</button>
    {!canFrame&&<span>Framing unavailable: no finite original interval.</span>}
   </li>;})}</ol>
  </>}
 </details>;
}
