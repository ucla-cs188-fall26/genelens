import {useOwnedJasparCollection} from './use-owned-jaspar-collection.js';
import React,{useEffect,useState,useMemo,useRef,useLayoutEffect,useCallback} from 'react';
import {usePublishProfileSettingsCatalog} from './use-publish-profile-settings-catalog.js';
import {JASPAR_LIBRARY,loadJasparVertebrates} from '../shared/jaspar-library.js';
import {profileSettingsId,verifiedProfileTarget} from '../shared/profile-settings.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';
import {useResultPresentation,useAutomaticDetail} from './automatic-result-presentation-context.js';
import {SettingsControl,SettingsUnavailableTargets,useSettingsDisclosure,useSettingsDestinationContext} from './settings-destination-context.js';

export function useJasparCollectionController({enabled=true,scope='',jasparInput}){
  const owned=useOwnedJasparCollection(jasparInput,enabled,scope);
  const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0),owner=useMemo(()=>({}),[enabled,scope]),committed=useRef(null),flight=useRef(null);
  useLayoutEffect(()=>{committed.current=owner;return()=>{if(committed.current===owner)committed.current=null;};},[owner]);
  useEffect(()=>{
    if(!enabled||jasparInput!==undefined)return;
    const token={owner,status:'pending'};flight.current=token;
    const current=()=>committed.current===owner&&flight.current===token&&token.status==='pending';
    setSnapshot({owner,status:'pending',library:null,error:''});
    loadJasparVertebrates().then(library=>{if(current()){token.status='ready';setSnapshot({owner,status:'ready',library,error:''});}}).catch(error=>{if(current()){token.status='failed';setSnapshot({owner,status:'failed',library:null,error:typeof error?.message==='string'?error.message.slice(0,2000):'Pinned collection unavailable.'});}});
    return()=>{token.status='retired';if(flight.current===token)flight.current=null;};
  },[owner,epoch,jasparInput!==undefined]);
  const retry=useCallback(()=>{
    const token=flight.current;if(!enabled||committed.current!==owner||token?.owner!==owner||token.status!=='failed')return;
    token.status='retired';setSnapshot({owner,status:'pending',library:null,error:''});setEpoch(value=>value+1);
  },[enabled,owner]);
  const current=enabled&&snapshot?.owner===owner?snapshot:null;
  const legacy=useMemo(()=>({status:!enabled?'disabled':current?.status||'pending',library:current?.library||null,error:current?.error||'',retry}),[enabled,current,retry]);
  return jasparInput===undefined?legacy:owned;
}
function JasparCollection({value,onChange,sequenceLength,controller,presentation}){
  const owned=useResultPresentation(),providedController=controller||owned?.jasparController;
  const localController=useJasparCollectionController({enabled:!providedController});
  const [localQuery,setLocalQuery]=useState(''),[localPage,setLocalPage]=useState(0),localDetail=useAutomaticDetail('jaspar:collection');
  controller=providedController||localController;presentation=presentation||owned;
  // AutomaticAnalysis owns the same controller above its row-visibility gate.
  // Standalone collection callers retain the original publication capability.
  usePublishProfileSettingsCatalog(controller,!(owned?.profileCatalogPublished===true&&owned.jasparController===controller));
  const detail=presentation?presentation.detail('jaspar:collection',false):localDetail;
  const {library,error}=controller;
  const destination=useSettingsDestinationContext(),requestedTarget=controller.status==='ready'?verifiedProfileTarget(destination?.id,library):null;
  const [requestedWindow,setRequestedWindow]=useState(null);
  useSettingsDisclosure({ids:[...['query','preset','clear','previous','next','retry'].map(id=>'settings.jaspar.'+id),...(requestedTarget?[destination.id]:[])],open:detail.open,onOpen:()=>detail.setOpen(true)});
  useEffect(()=>{
    if(!requestedTarget||!destination?.controller.pending(destination.scope,destination.id))return;
    setRequestedWindow(previous=>previous?.token===destination.token&&previous.scope===destination.scope?previous:{token:destination.token,scope:destination.scope,id:destination.id,page:Math.floor(library.motifs.indexOf(requestedTarget)/40)});
  },[destination,requestedTarget,library]);
  const query=presentation?presentation.value('jaspar:query',''):localQuery,page=presentation?presentation.value('jaspar:page',0):localPage;
  const setQuery=value=>presentation?presentation.set('jaspar:query',value.slice(0,512),''):setLocalQuery(value.slice(0,512));
  const setPage=value=>presentation?presentation.set('jaspar:page',value,0):setLocalPage(value);
  const selected=value||JASPAR_PRESET.map(motif=>motif.id),filtered=(library?.motifs||[]).filter(motif=>`${motif.id} ${motif.name}`.toLowerCase().includes(query.toLowerCase()));
  const exactWindow=!!requestedTarget&&requestedWindow?.token===destination?.token&&requestedWindow?.scope===destination?.scope&&requestedWindow.id===destination.id;
  const rowPool=exactWindow?library.motifs:filtered,rowPage=exactWindow?requestedWindow.page:page;
  const goPage=next=>exactWindow?setRequestedWindow(previous=>({...previous,page:typeof next==='function'?next(previous.page):next})):setPage(next);
  const windows=(library?.motifs||[]).filter(motif=>selected.includes(motif.id)).reduce((sum,motif)=>sum+Math.max(0,sequenceLength-motif.width+1),0);
  function toggle(id){onChange(selected.includes(id)?selected.filter(value=>value!==id):[...selected,id]);}
  return <details {...detail}><summary>Choose regulatory profiles · {selected.length}/{JASPAR_LIBRARY.count} selected</summary>
    <p>Complete pinned JASPAR 2026 CORE vertebrate library. Defaults select five TP53/CTCF/MYC profiles; other models are not evaluated until selected. Up to 100 models / 1,000,000 model windows per local batch. Declared reporting threshold: conservative p ≤ 0.0001 and log2-odds ≥ 0 (unless overridden). This is not an adjusted-p or FDR significance cutoff.</p>
    <a href={JASPAR_LIBRARY.source} target="_blank" rel="noreferrer">Original collection · CC BY 4.0</a>
    {error&&<p role="alert">{error}</p>}<SettingsUnavailableTargets ids={['settings.jaspar.retry']} available={controller.status==='failed'} ready={detail.open} reason="Retry is available only after collection verification fails; arrival did not start a retry."/>{controller.status==='failed'&&<SettingsControl id="settings.jaspar.retry" ready={detail.open}><button type="button" onClick={controller.retry}>Retry JASPAR collection</button></SettingsControl>}{!library&&!error&&controller.status!=='disabled'&&<p role="status">Loading and verifying collection checksum…</p>}
    <label>Find JASPAR profiles <SettingsControl id="settings.jaspar.query" ready={detail.open}><input value={query} onChange={event=>{setRequestedWindow(null);setQuery(event.target.value);setPage(0);}}/></SettingsControl></label>
    {exactWindow&&<p role="status">Showing requested {requestedTarget.id} in the verified catalog, page {rowPage+1}. Your filter and page draft are retained; closing this settings request restores them. No profile was selected by arrival.</p>}
    <p>{library?<>{filtered.length} matching catalog records · {windows.toLocaleString()} selected model windows {windows>1000000?'— exceeds local batch budget':''}.</>:<>Catalog records and selected model windows unavailable until the pinned collection is verified.</>}</p>
    <SettingsControl id="settings.jaspar.preset" ready={detail.open}><button onClick={()=>onChange(JASPAR_PRESET.map(motif=>motif.id))}>Restore core preset</button></SettingsControl><SettingsControl id="settings.jaspar.clear" ready={detail.open}><button onClick={()=>onChange([])}>Clear profile selection</button></SettingsControl>
    <ul>{rowPool.slice(rowPage*40,(rowPage+1)*40).map(motif=><li key={motif.id}><label><SettingsControl id={profileSettingsId(library.sha256,motif.id)} ready={detail.open&&(!requestedTarget||exactWindow)} unavailableReason={!motif.supported?'This matrix width is unsupported by the existing local scanner. Arrival did not select it.':'The existing 100-profile selection limit is reached. Arrival did not change the selection.'}><input type="checkbox" checked={selected.includes(motif.id)} disabled={!selected.includes(motif.id)&&(selected.length>=100||!motif.supported)} onChange={()=>toggle(motif.id)}/></SettingsControl>{motif.id} · {motif.name} · {motif.width} bases{!motif.supported?' · unsupported width':''}</label></li>)}</ul>
    <SettingsControl id="settings.jaspar.previous" ready={detail.open} unavailableReason="Already on the first profile page."><button disabled={rowPage===0} onClick={()=>goPage(value=>value-1)}>Previous profiles</button></SettingsControl><SettingsControl id="settings.jaspar.next" ready={detail.open} unavailableReason="No further matching profile page is available."><button disabled={(rowPage+1)*40>=rowPool.length} onClick={()=>goPage(value=>value+1)}>Next profiles</button></SettingsControl>
    {library&&<small>Verified {library.motifs.length}/{JASPAR_LIBRARY.count} profiles · SHA-256 {library.sha256} · retrieved {library.retrievedAt}. PFM pseudocount: 1 total, uniform prior.</small>}
  </details>;
}

// Native caret/draft updates do not change the catalog controls. Retain normal
// local query/page/library updates and explicit profile/length invalidation.
export default React.memo(JasparCollection);
