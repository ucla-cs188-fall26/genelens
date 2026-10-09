import React, { useEffect, useMemo, useRef, useState } from 'react';
import { automaticSource, importProfileCollection, localDependencyKey, MOTIF_COLLECTIONS, transcriptModel } from '../shared/automatic-analysis.js';
import { createAnnotationProvenance } from '../shared/annotation-provenance.js';

const defaults={motifs:true,collection:'',backgroundMode:'uniform',background:{A:.25,C:.25,G:.25,T:.25},profileThreshold:'',orfs:false,orfMinLength:30,guides:false,primers:false,primerLength:20,paused:false};
function readSettings(key) { try { return {...defaults,...JSON.parse(localStorage.getItem(key)||'null')}; } catch { return {...defaults}; } }

/** The worker owns bounded local compute only; presentation changes are not dependencies. */
export function useAutomaticAnalysis({state,selected,range,owner='workspace',settings,domain='project',coverage,enabled=true}) {
  const transcript=useMemo(()=>transcriptModel(selected),[selected]);
  const [halo,setHalo]=useState(null);
  const haloIdentity=JSON.stringify([domain,state.genome,state.chrom,state.start,state.sequence]);
  useEffect(()=>{
    if(!enabled||settings.paused||domain!=='reference'||!settings.motifs||!state.sequence)return;
    const controller=new AbortController();let cancelled=false;
    const width=Math.min(99,Math.floor((100000-state.sequence.length)/2));
    const bounds=[{side:'left',start:Math.max(0,state.start-width),end:state.start},{side:'right',start:state.start+state.sequence.length,end:state.start+state.sequence.length+width}];
    Promise.all(bounds.map(async bound=>{
      if(bound.end===bound.start)return {side:bound.side,sequence:''};
      try {const response=await fetch('/api/region?'+new URLSearchParams({genome:state.genome,chrom:state.chrom,start:bound.start,end:bound.end,tracks:'false'}),{signal:controller.signal});const data=await response.json();if(!response.ok||data.genome!==state.genome||data.chrom!==state.chrom||data.start!==bound.start||data.end!==bound.end||data.sequence?.length!==bound.end-bound.start)throw new Error('Missing halo');return {side:bound.side,sequence:data.sequence};}catch{return {side:bound.side,sequence:'',unavailable:true};}
    })).then(parts=>{if(!cancelled)setHalo({identity:haloIdentity,...Object.fromEntries(parts.map(part=>[part.side,part.sequence])),partial:parts.some(part=>part.unavailable)});});
    return()=>{cancelled=true;controller.abort();};
  },[haloIdentity,enabled,settings.paused,settings.motifs]);
  const referenceIdentity=JSON.stringify({owner,genome:state.genome,chrom:state.chrom,start:state.start,end:state.start+state.reference.length,transcript});
  const [completion,setCompletion]=useState(null);
  useEffect(()=>{
    if(!enabled||settings.paused||!transcript||state.genome==='custom'||transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome)return;
    const missing=transcript.exons.flatMap(exon=>{
      const start=Math.max(exon.start,transcript.cdsStart),end=Math.min(exon.end,transcript.cdsEnd);
      if(end<=start)return [];
      return [{start,end:Math.min(end,state.start)},{start:Math.max(start,state.start+state.reference.length),end}].filter(segment=>segment.end>segment.start);
    });
    if(!missing.length){setCompletion({identity:referenceIdentity,segments:[]});return;}
    if(missing.length>64||missing.reduce((sum,segment)=>sum+segment.end-segment.start,0)>100000){setCompletion({identity:referenceIdentity,segments:[],error:'Reference CDS completion exceeds the 64-segment / 100 kb local limit.'});return;}
    const controller=new AbortController();let stopped=false;
    (async()=>{
      const segments=[];
      for(const interval of missing){
        const response=await fetch('/api/region?'+new URLSearchParams({genome:state.genome,chrom:state.chrom,...interval,tracks:'false'}),{signal:controller.signal});
        const segment=await response.json();if(!response.ok)throw new Error(segment.error||'Reference completion failed.');
        if(segment.genome!==state.genome||segment.chrom!==state.chrom||segment.start!==interval.start||segment.end!==interval.end||segment.sequence?.length!==interval.end-interval.start)throw new Error('Reference completion identity mismatch.');
        segments.push(segment);
      }
      if(!stopped)setCompletion({identity:referenceIdentity,segments});
    })().catch(error=>{if(!stopped)setCompletion({identity:referenceIdentity,segments:[],error:error.message});});
    return()=>{stopped=true;controller.abort();};
  },[referenceIdentity,enabled,settings.paused]);
  const completedReference=completion?.identity===referenceIdentity?completion:null;
  // Never structured-clone histories, tracks, or saved jobs into scientific workers.
  const currentHalo=halo?.identity===haloIdentity?halo:null;
  const input={state:{sequence:state.sequence,reference:state.reference,genome:state.genome,chrom:state.chrom,start:state.start,sequenceRevision:state.sequenceRevision,draftMappingUnknown:state.draftMappingUnknown,analysisReferenceSegments:completedReference?.segments||[],analysisHalo:currentHalo},range,owner,transcript,settings,domain,coverage:coverage?{...coverage,halo:currentHalo?{left:currentHalo.left.length,right:currentHalo.right.length,partial:currentHalo.partial}:'pending'}:undefined};
  const key=localDependencyKey(input),[completed,setCompleted]=useState(null),[nonce,setNonce]=useState(0);
  const request=useRef(0),workerRef=useRef(null);
  useEffect(()=>{
    const worker=new Worker(new URL('./automatic-analysis.worker.js',import.meta.url),{type:'module'});workerRef.current=worker;
    worker.onmessage=({data})=>{if(data.id===request.current)setCompleted(data);};
    return()=>{worker.terminate();workerRef.current=null;request.current++;};
  },[]);
  useEffect(()=>{
    if(!enabled||settings.paused||!state.sequence)return;
    const id=++request.current;
    const timer=setTimeout(()=>{
      const worker=workerRef.current;if(!worker)return;
      worker.onerror=()=>{if(id===request.current)setCompleted({key,error:'Local analysis worker failed. Reload to recover the worker.'});};
      worker.postMessage({id,key,input});
    },180);
    return()=>{clearTimeout(timer);request.current++;};
  },[key,nonce,settings.paused,enabled]);
  const current=completed?.key===key;
  return {status:!enabled?'disabled during replay':!state.sequence?'unavailable':settings.paused?'paused':!current?'pending':completed.error?'failed':'ready',result:enabled&&current?completed.result:null,error:current?completed.error:null,referenceError:completedReference?.error,runNow:()=>setNonce(value=>value+1)};
}

export default function AutomaticAnalysis({state:workingState,selected,range:workingRange,owner,onSelect,onAnnotate,onResults,reference,browsingReference=false,draft,enabled=true}) {
  const storageKey='biolens:automatic-local:v1';
  const [settings,setSettings]=useState(()=>readSettings(storageKey));
  const [importError,setImportError]=useState('');
  const source=automaticSource({state:workingState,reference,browsingReference,draft,owner,range:browsingReference?selected?.anchor:workingRange});
  const {state,range,domain,coverage}=source;
  const effective=useMemo(()=>({...settings,background:settings.backgroundMode==='custom'?settings.background:undefined,collection:settings.collection||(MOTIF_COLLECTIONS.find(collection=>collection.assemblies?.includes(state.genome))?.id||'')}),[settings,state.genome]);
  const analysis=useAutomaticAnalysis({state,selected,range,owner,settings:effective,domain,coverage,enabled});
  const update=patch=>setSettings(previous=>({...previous,...patch}));
  useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify(settings));}catch{}},[settings]);
  useEffect(()=>{onResults?.(analysis.result,analysis.status);},[analysis.result,analysis.status,onResults]);
  const result=analysis.result;
  const latestResult=useRef(null);latestResult.current=result;
  async function annotateMotif(item){
    const captured=result;
    try {
      const provenance=await createAnnotationProvenance({engine:captured.engine,collection:captured.motifs.collection.id,version:captured.motifs.collection.version,motifId:item.name||item.id,type:item.type,strand:item.strand,score:item.score,background:captured.motifs.background,thresholdPolicy:captured.motifs.thresholdPolicy,source:captured.source});
      if(latestResult.current!==captured)return;
      await onAnnotate?.({...item,...(domain==='reference'?{domain,assembly:state.genome,contig:state.chrom,start:state.start+item.start,end:state.start+item.end}:{}),provenance});
    }catch(error){setImportError(error.message);}
  }
  const select=(item,kind)=>onSelect?.({...item,kind,name:item.name||item.id,start:state.start+item.start,end:state.start+item.end,genome:state.genome,chrom:state.chrom,localAnalysis:true,domain,workingRange:domain==='project'?{start:item.start,end:item.end}:undefined,anchor:domain==='reference'?{domain:'reference',kind:'interval',assembly:state.genome,contig:state.chrom,start:state.start+item.start,end:state.start+item.end}:undefined,provenance:{engine:result.engine,source:result.source}});
  return <section className="automatic-analysis" aria-label="Automatic local analysis">
    <h3>Automatic local context</h3>
    <p role="status">{analysis.status} · {domain==='reference'?'Reference tile':source.status==='draft'?'Intended local draft':'Working construct'} {state.genome}/{state.chrom} · {state.sequence.length.toLocaleString()} bases</p>
    <small>Uses the named {domain==='reference'?'reference':'working'} sequence. Predictions are not measurements.</small>
    {coverage&&<p>Coverage [{coverage.start}, {coverage.end}): {coverage.scope}. {coverage.boundaryPolicy}</p>}
    <div><label><input type="checkbox" checked={settings.paused} onChange={event=>update({paused:event.target.checked})}/> Pause local refresh</label> <button disabled={settings.paused||!enabled} onClick={analysis.runNow}>Run now</button></div>
    {analysis.error&&<p role="alert">{analysis.error}</p>}
    <fieldset><legend>Local layers</legend>
      <label><input type="checkbox" checked={settings.motifs} onChange={event=>update({motifs:event.target.checked})}/> Automatic motifs</label>
      <label>Motif collection <select value={effective.collection} onChange={event=>update({collection:event.target.value})}><option value="">Choose a compatible collection</option>{[...MOTIF_COLLECTIONS,...(settings.importedCollection?[settings.importedCollection]:[])].map(collection=><option key={collection.id} value={collection.id}>{collection.label}</option>)}</select></label>
      <label>Motif background <select value={settings.backgroundMode} onChange={event=>update({backgroundMode:event.target.value})}><option value="uniform">Fixed uniform A/C/G/T = 0.25</option><option value="custom">Custom fixed probabilities</option></select></label>
      {settings.backgroundMode==='custom'&&<fieldset><legend>Fixed motif background probabilities (sum = 1)</legend>{['A','C','G','T'].map(base=><label key={base}>{base}<input aria-label={`Motif background ${base}`} type="number" min="0.000001" max="0.999999" step="0.01" value={Number.isNaN(settings.background?.[base])?'':settings.background?.[base]??''} onChange={event=>update({background:{...settings.background,[base]:event.target.value===''?NaN:Number(event.target.value)}})}/></label>)}</fieldset>}
      <label>Global profile log2-odds threshold <input aria-label="Global profile log2-odds threshold" type="number" min="-1000" max="1000" step="0.1" placeholder="Use collection thresholds" value={settings.profileThreshold} onChange={event=>update({profileThreshold:event.target.value})}/></label>
      <small>Blank preserves each profile's declared threshold. Exact/IUPAC patterns do not use scores. Changing the fixed background rescans both baseline and current sequence across their full scope; no p-values or q-values are calculated.</small>
      <details><summary>Import versioned profile collection</summary><p>JSON: id, version, taxon, source, motifs: [&#123;id, version, pfm: &#123;A: [], C: [], G: [], T: []&#125;, threshold&#125;]. Supply compatible JASPAR profile counts and a declared log2-odds threshold. No significance estimates are fabricated.</p><label>Profile collection file <input type="file" accept=".json,application/json" onChange={async event=>{const file=event.target.files?.[0];if(!file)return;try{if(file.size>250000)throw new Error('Collection file limit: 250 KB.');const collection=importProfileCollection(JSON.parse(await file.text()));update({importedCollection:collection,collection:collection.id});setImportError('');}catch(error){setImportError(error.message);}event.target.value='';}}/></label>{importError&&<p role="alert">{importError}</p>}<small>Count pseudocount: 1 total with uniform prior. Scoring uses the fixed background selected above. Both strands; scope follows the named sequence.</small></details>
      <label><input type="checkbox" checked={settings.orfs} onChange={event=>update({orfs:event.target.checked})}/> ORF candidates · Standard code 1, ATG, linear</label>
      {settings.orfs&&<label>Minimum ORF bases <input type="number" min="3" max="100000" value={settings.orfMinLength} onChange={event=>update({orfMinLength:event.target.value})}/></label>}
      <label><input type="checkbox" checked={settings.guides} onChange={event=>update({guides:event.target.checked})}/> SpCas9 NGG guide candidates</label>
      <label><input type="checkbox" checked={settings.primers} onChange={event=>update({primers:event.target.checked})}/> Primer geometry around exact selection</label>
      {settings.primers&&<label>Primer length <input type="number" min="15" max="35" value={settings.primerLength} onChange={event=>update({primerLength:event.target.value})}/></label>}
    </fieldset>
    {result&&<>
      {result.source.coverage?.halo&&<small>Motif boundary halo: {typeof result.source.coverage.halo==='string'?result.source.coverage.halo:`${result.source.coverage.halo.left} bases left / ${result.source.coverage.halo.right} right${result.source.coverage.halo.partial?' · incomplete; unloaded windows unknown':''}`}. Statistics retain their loaded-tile scope.</small>}
      {analysis.referenceError&&<p role="status">Transcript reference completion: {analysis.referenceError}</p>}
      <h4>Sequence summary</h4>
      {result.motifs&&<p>Profile scoring background: {Object.entries(result.motifs.background).map(([base,value])=>`${base} ${value}`).join(' · ')}. {result.motifs.thresholdPolicy}. No statistical significance calculation.</p>}
      {[[domain==='reference'?'Loaded reference tile':'Whole working sequence',result.summary],['Selection',result.selection]].filter(([,summary])=>summary).map(([label,summary])=><p key={label}>{label}: {summary.length} positions · {summary.unknown} ambiguous/unknown · GC {summary.gc==null?'unresolved':`${(summary.gc*100).toFixed(1)}%`} of {summary.evaluated} A/C/G/T positions. A {summary.counts.A}, C {summary.counts.C}, G {summary.counts.G}, T {summary.counts.T}.</p>)}
      {result.motifs&&<details open><summary>Motifs · {result.motifs.total} sites{result.motifs.capped?' · capped at 1,000':''}</summary><p>{result.motifs.collection.meaning} {result.motifs.coverage.evaluated}/{result.motifs.coverage.windows} windows evaluated; {result.motifs.coverage.skipped} skipped for ambiguity. Both strands; palindromes grouped. No p/q-values.</p><p>Compared with immutable baseline: {['gained','lost','retained','changed-score','not-evaluable'].map(type=>`${result.motifs.comparison.changes.filter(change=>change.type===type).length} ${type}`).join(' · ')}.</p><ResultList items={result.motifs.hits} onSelect={item=>select(item,'Motif prediction')} onAnnotate={onAnnotate&&source.status!=='draft'?annotateMotif:null}/></details>}
      {result.orfs&&<details><summary>ORF candidates · {result.orfs.total||0}{result.orfs.capped?' · capped':''}</summary><p>{result.orfs.partialPolicy}</p><ResultList items={result.orfs.candidates} onSelect={item=>select(item,'ORF candidate')}/></details>}
      {result.guides&&<details><summary>Guide candidates · {result.guides.total||0}{result.guides.capped?' · capped at 500':''}</summary><p>{result.guides.specificity}</p><ResultList items={result.guides.candidates} onSelect={item=>select(item,'Guide candidate')}/></details>}
      {result.primers&&<details open><summary>Primer geometry · {result.primers.status} · {result.primers.total||0}{result.primers.capped?' · capped at 100':''}</summary><p>{result.primers.reason||result.primers.assumptions}</p><ResultList items={result.primers.candidates} onSelect={item=>select(item,'Primer candidate')}/></details>}
      <details open><summary>Selected transcript context · {result.transcript?.status||'unresolved'}</summary><p>{result.transcript?.reason||(!result.transcript?'Select an annotated transcript with exon/CDS metadata.':`${result.transcript.transcript.id} · ${result.transcript.transcript.strand} strand · Standard genetic code 1`)}</p>{result.transcript?.protein&&<><p>{result.transcript.input}</p><code style={{overflowWrap:'anywhere'}}>{result.transcript.protein}</code><p>{result.transcript.residues.length} mapped residues · {result.transcript.incompleteCodon} trailing bases</p></>}{result.consequences?.status==='ready'&&<p>Full-draft consequences: {result.consequences.changes.length} changed codons · {result.consequences.frameChanged?'coding-frame change':'frame retained'} · {result.consequences.spliceOverlap.length} affected splice boundaries (outcome uncertain). {result.consequences.interpretation}</p>}</details>
      {result.transcript?.residues&&<details><summary>Codon and source-base mappings</summary><p>Coordinates below are zero-based. Inserted bases have no source coordinate; reference flanks have no working coordinate.</p><ol>{result.transcript.residues.slice(0,200).map(residue=><li key={residue.index}>{residue.index}: {residue.codon} → {residue.aminoAcid} · working [{residue.bases.map(base=>base.working??'reference').join(', ')}] · source [{residue.bases.map(base=>base.source??'inserted').join(', ')}]</li>)}</ol>{result.transcript.residues.length>200&&<small>Showing first 200 residue mappings; complete mapping retained in result.</small>}</details>}
      {result.consequences?.changes?.length>0&&<details><summary>Codon consequences</summary><ul>{result.consequences.changes.slice(0,200).map(change=><li key={change.residue}>Residue {change.residue}: {change.before||'—'} ({change.beforeAminoAcid||'—'}) → {change.after||'—'} ({change.afterAminoAcid||'—'}) · {change.type}</li>)}</ul><small>First 200 shown. Baseline: immutable loaded reference; current: full constructed working draft. Unphased imported alternatives are not combined.</small></details>}
    </>}
  </section>;
}
function ResultList({items=[],onSelect,onAnnotate}) {
  const [limit,setLimit]=useState(20);
  return <><ul>{items.slice(0,limit).map(item=><li key={item.id}><button onClick={()=>onSelect(item)}>{item.name||item.id}: [{item.start}, {item.end}) {item.strand||''}{item.partial?' · partial':''}</button>{onAnnotate&&<button onClick={()=>onAnnotate(item)}>Save hit as annotation</button>}</li>)}</ul>{items.length>limit&&<button onClick={()=>setLimit(value=>value+50)}>Show 50 more ({items.length-limit} remaining)</button>}</>;
}
