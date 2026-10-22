import React,{useEffect,useState,useMemo,useRef,useLayoutEffect,useCallback} from 'react';
import {JASPAR_LIBRARY,loadJasparVertebrates} from '../shared/jaspar-library.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';
import {useResultPresentation,useAutomaticDetail} from './automatic-result-presentation-context.js';

export function useJasparCollectionController({enabled=true,scope=''}){
  const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0),owner=useMemo(()=>({}),[enabled,scope]),committed=useRef(null),flight=useRef(null);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  useEffect(()=>{
    if(!enabled)return;
    const token={owner,status:'pending'};flight.current=token;
    const current=()=>committed.current===owner&&flight.current===token&&token.status==='pending';
    setSnapshot({owner,status:'pending',library:null,error:''});
    loadJasparVertebrates().then(library=>{if(current()){token.status='ready';setSnapshot({owner,status:'ready',library,error:''});}}).catch(error=>{if(current()){token.status='failed';setSnapshot({owner,status:'failed',library:null,error:typeof error?.message==='string'?error.message.slice(0,2000):'Pinned collection unavailable.'});}});
    return()=>{token.status='retired';if(flight.current===token)flight.current=null;};
  },[owner,epoch]);
  const retry=useCallback(()=>{
    const token=flight.current;if(!enabled||committed.current!==owner||token?.owner!==owner||token.status!=='failed')return;
    token.status='retired';setSnapshot({owner,status:'pending',library:null,error:''});setEpoch(value=>value+1);
  },[enabled,owner]);
  const current=enabled&&snapshot?.owner===owner?snapshot:null;
  return useMemo(()=>({status:!enabled?'disabled':current?.status||'pending',library:current?.library||null,error:current?.error||'',retry}),[enabled,current,retry]);
}
function JasparCollection({value,onChange,sequenceLength,controller,presentation}){
  const owned=useResultPresentation(),providedController=controller||owned?.jasparController;
  const localController=useJasparCollectionController({enabled:!providedController});
  const [localQuery,setLocalQuery]=useState(''),[localPage,setLocalPage]=useState(0),localDetail=useAutomaticDetail('jaspar:collection');
  controller=providedController||localController;presentation=presentation||owned;
  const {library,error}=controller;
  const query=presentation?presentation.value('jaspar:query',''):localQuery,page=presentation?presentation.value('jaspar:page',0):localPage;
  const setQuery=value=>presentation?presentation.set('jaspar:query',value.slice(0,512),''):setLocalQuery(value.slice(0,512));
  const setPage=value=>presentation?presentation.set('jaspar:page',value,0):setLocalPage(value);
  const selected=value||JASPAR_PRESET.map(motif=>motif.id),filtered=(library?.motifs||[]).filter(motif=>`${motif.id} ${motif.name}`.toLowerCase().includes(query.toLowerCase()));
  const windows=(library?.motifs||[]).filter(motif=>selected.includes(motif.id)).reduce((sum,motif)=>sum+Math.max(0,sequenceLength-motif.width+1),0);
  function toggle(id){onChange(selected.includes(id)?selected.filter(value=>value!==id):[...selected,id]);}
  return <details {...(presentation?presentation.detail('jaspar:collection',false):localDetail)}><summary>Choose regulatory profiles · {selected.length}/{JASPAR_LIBRARY.count} selected</summary>
    <p>Complete pinned JASPAR 2026 CORE vertebrate library. Defaults select five TP53/CTCF/MYC profiles; other models are not evaluated until selected. Up to 100 models / 1,000,000 model windows per local batch. Declared reporting threshold: conservative p ≤ 0.0001 and log2-odds ≥ 0 (unless overridden). This is not an adjusted-p or FDR significance cutoff.</p>
    <a href={JASPAR_LIBRARY.source} target="_blank" rel="noreferrer">Original collection · CC BY 4.0</a>
    {error&&<p role="alert">{error}</p>}{controller.status==='failed'&&<button type="button" onClick={controller.retry}>Retry JASPAR collection</button>}{!library&&!error&&controller.status!=='disabled'&&<p role="status">Loading and verifying collection checksum…</p>}
    <label>Find JASPAR profiles <input value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/></label>
    <p>{library?<>{filtered.length} matching catalog records · {windows.toLocaleString()} selected model windows {windows>1000000?'— exceeds local batch budget':''}.</>:<>Catalog records and selected model windows unavailable until the pinned collection is verified.</>}</p>
    <button onClick={()=>onChange(JASPAR_PRESET.map(motif=>motif.id))}>Restore core preset</button><button onClick={()=>onChange([])}>Clear profile selection</button>
    <ul>{filtered.slice(page*40,(page+1)*40).map(motif=><li key={motif.id}><label><input type="checkbox" checked={selected.includes(motif.id)} disabled={!selected.includes(motif.id)&&(selected.length>=100||!motif.supported)} onChange={()=>toggle(motif.id)}/>{motif.id} · {motif.name} · {motif.width} bases{!motif.supported?' · unsupported width':''}</label></li>)}</ul>
    <button disabled={page===0} onClick={()=>setPage(value=>value-1)}>Previous profiles</button><button disabled={(page+1)*40>=filtered.length} onClick={()=>setPage(value=>value+1)}>Next profiles</button>
    {library&&<small>Verified {library.motifs.length}/{JASPAR_LIBRARY.count} profiles · SHA-256 {library.sha256} · retrieved {library.retrievedAt}. PFM pseudocount: 1 total, uniform prior.</small>}
  </details>;
}

// Native caret/draft updates do not change the catalog controls. Retain normal
// local query/page/library updates and explicit profile/length invalidation.
export default React.memo(JasparCollection);
