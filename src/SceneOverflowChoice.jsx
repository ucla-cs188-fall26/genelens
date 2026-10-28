import {secondaryPointerActivation,framingActivation,framingGestureLabel} from '../shared/platform-shortcuts.js';
import React, {useState,useRef,useMemo,useLayoutEffect} from 'react';

export default function OverflowChoice({records,label,onSelect,onNavigate,recordLabel=record=>record.name||record.kind||"Record",recordLocation=record=>`${record.start+1}–${record.end}`,disabled=false}){
  const [page,setPage]=useState(0),pageCount=Math.max(1,Math.ceil(records.length/100)),current=Math.min(page,pageCount-1);
  const owner=useRef(null),interaction=useRef(null);
  // A native select change event need not carry modifier keys. Capture intent
  // from its actual initiating pointer/key event, never from a previous change.
  const token=useMemo(()=>({records,onSelect}),[records,onSelect,disabled]),clear=()=>{interaction.current=null;};
  useLayoutEffect(()=>{owner.current=token;clear();return()=>{if(owner.current===token)owner.current=null;if(interaction.current?.owner===token)clear();};},[token]);
  const begin=event=>{interaction.current=!disabled&&owner.current===token?{owner:token,secondary:secondaryPointerActivation(event),zoom:framingActivation(event)}:null;};
  return <label className="scene-overflow-choice">{label}<select disabled={disabled} aria-label={`Inspect ${label}`} title={"Choose a record to inspect. "+framingGestureLabel()+" frames its verified source; explicit Frame is also available in the Inspector."} value="" onPointerDown={begin} onKeyDown={event=>{if(event.key==='Escape')clear();else begin(event);}} onBlur={clear} onPointerCancel={clear} onChange={event=>{
    if(disabled||owner.current!==token)return;
    const intent=interaction.current;clear();if(intent?.owner===token&&intent.secondary)return;
    const raw=event.target.value;if(typeof raw!=='string'||!/^(0|[1-9]\d*)$/.test(raw))return;
    const index=Number(raw);if(!Number.isSafeInteger(index)||index>=records.length)return;
    const record=records[index];if(!record)return;
    const feature={...record,start:record.recordStart??record.start,end:record.recordEnd??record.end};
    onSelect(feature,{zoom:intent?.owner===token&&intent.zoom===true});
  }}><option value="">Choose record to inspect</option>{records.slice(current*100,(current+1)*100).map((record,index)=><option key={index+current*100} value={index+current*100}>{recordLabel(record)} · {recordLocation(record)}</option>)}</select>{pageCount>1&&<span><button disabled={current===0} aria-label="Previous overflow records" onClick={()=>setPage(current-1)}>Previous</button> {current+1}/{pageCount} <button disabled={current>=pageCount-1} aria-label="Next overflow records" onClick={()=>setPage(current+1)}>Next</button></span>}</label>;
}
