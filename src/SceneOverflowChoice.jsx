import React, {useState} from 'react';

export default function OverflowChoice({records,label,onSelect,onNavigate,recordLabel=record=>record.name||record.kind||"Record"}){
  const [page,setPage]=useState(0),pageCount=Math.max(1,Math.ceil(records.length/100)),current=Math.min(page,pageCount-1);
  return <label className="scene-user">{label}<select aria-label={`Focus ${label}`} value="" onChange={event=>{
    const record=records[Number(event.target.value)];if(!record)return;
    const feature={...record,start:record.recordStart??record.start,end:record.recordEnd??record.end};
    onSelect(feature);if(event.ctrlKey)onNavigate?.((feature.start+feature.end)/2,Math.max(24,(feature.end-feature.start)*1.2));
  }}><option value="">Choose record to focus</option>{records.slice(current*100,(current+1)*100).map((record,index)=><option key={index+current*100} value={index+current*100}>{recordLabel(record)} · {record.start+1}–{record.end}</option>)}</select>{pageCount>1&&<span><button disabled={current===0} aria-label="Previous overflow records" onClick={()=>setPage(current-1)}>Previous</button> {current+1}/{pageCount} <button disabled={current>=pageCount-1} aria-label="Next overflow records" onClick={()=>setPage(current+1)}>Next</button></span>}</label>;
}
