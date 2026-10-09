import React,{useEffect,useState} from 'react';
import {JASPAR_LIBRARY,loadJasparVertebrates} from '../shared/jaspar-library.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';

function JasparCollection({value,onChange,sequenceLength}){
  const [library,setLibrary]=useState(null),[error,setError]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0);
  useEffect(()=>{let cancelled=false;loadJasparVertebrates().then(result=>{if(!cancelled)setLibrary(result);}).catch(error=>{if(!cancelled)setError(error.message);});return()=>{cancelled=true;};},[]);
  const selected=value||JASPAR_PRESET.map(motif=>motif.id),filtered=(library?.motifs||[]).filter(motif=>`${motif.id} ${motif.name}`.toLowerCase().includes(query.toLowerCase()));
  const windows=(library?.motifs||[]).filter(motif=>selected.includes(motif.id)).reduce((sum,motif)=>sum+Math.max(0,sequenceLength-motif.width+1),0);
  function toggle(id){onChange(selected.includes(id)?selected.filter(value=>value!==id):[...selected,id]);}
  return <details><summary>Choose regulatory profiles · {selected.length}/{JASPAR_LIBRARY.count} selected</summary>
    <p>Complete pinned JASPAR 2026 CORE vertebrate library. Defaults select five TP53/CTCF/MYC profiles; other models are not evaluated until selected. Up to 100 models / 1,000,000 model windows per local batch. Declared reporting threshold: conservative p ≤ 0.0001 and log2-odds ≥ 0 (unless overridden). This is not an adjusted-p or FDR significance cutoff.</p>
    <a href={JASPAR_LIBRARY.source} target="_blank" rel="noreferrer">Original collection · CC BY 4.0</a>
    {error&&<p role="alert">{error}</p>}{!library&&!error&&<p role="status">Loading and verifying collection checksum…</p>}
    <label>Find JASPAR profiles <input value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/></label>
    <p>{filtered.length} matching catalog records · {windows.toLocaleString()} selected model windows {windows>1000000?'— exceeds local batch budget':''}.</p>
    <button onClick={()=>onChange(JASPAR_PRESET.map(motif=>motif.id))}>Restore core preset</button><button onClick={()=>onChange([])}>Clear profile selection</button>
    <ul>{filtered.slice(page*40,(page+1)*40).map(motif=><li key={motif.id}><label><input type="checkbox" checked={selected.includes(motif.id)} disabled={!selected.includes(motif.id)&&(selected.length>=100||!motif.supported)} onChange={()=>toggle(motif.id)}/>{motif.id} · {motif.name} · {motif.width} bases{!motif.supported?' · unsupported width':''}</label></li>)}</ul>
    <button disabled={page===0} onClick={()=>setPage(value=>value-1)}>Previous profiles</button><button disabled={(page+1)*40>=filtered.length} onClick={()=>setPage(value=>value+1)}>Next profiles</button>
    {library&&<small>Verified {library.motifs.length}/{JASPAR_LIBRARY.count} profiles · SHA-256 {library.sha256} · retrieved {library.retrievedAt}. PFM pseudocount: 1 total, uniform prior.</small>}
  </details>;
}

// Native caret/draft updates do not change the catalog controls. Retain normal
// local query/page/library updates and explicit profile/length invalidation.
export default React.memo(JasparCollection);
