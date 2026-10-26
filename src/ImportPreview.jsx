import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { detectImportFormat } from '../shared/import-detection.js';
import { createImportContext, customImportBaseline, importReferenceBaseline } from '../shared/import-source-context.js';
import { parseImportInWorker } from './parse-import-worker.js';
import { ARCHIVE_LIMITS } from '../shared/archive-format.js';
import { importSourcePresentation } from '../shared/import-source-presentation.js';
import {importDestinationPresentation} from './import-destination-presentation.js';

export function ImportPreview({ state, referenceState, chromosomes, workspaceId, revision, pending=false, onInputIntent, onImport, onError }) {
  const [assemblyMode,setAssemblyMode]=useState('displayed');
  const [reviewPage,setReviewPage]=useState(0);
  const assembly=assemblyMode==='displayed'?state.genome:null;
  const [format, setFormat] = useState("auto"), [text, setText] = useState(""), [prepared, setPrepared] = useState(null), [name, setName] = useState("Imported data"), [localSaving, setSaving] = useState(false), [parseError,setParseError]=useState('');
  const savingRef=useRef(false),saving=localSaving||pending;
  const controller = useRef(null), scheduled=useRef(null), epoch=useRef(0),fileEpoch=useRef(0),fileInput=useRef(null), [parsing, setParsing] = useState(false);
  const detection=useMemo(()=>detectImportFormat(text),[text]),resolvedFormat=format==='auto'?detection.format:format;
  const customBaseline=customImportBaseline(state);
  const contigsKey=JSON.stringify(state.genome==='custom'?customBaseline?.contigs||{}:Object.fromEntries(chromosomes.map(c=>[c.name,c.size])));
  const minimumsKey=JSON.stringify(customBaseline?.minimums||null);
  const reference=useMemo(()=>importReferenceBaseline(referenceState,assembly),[referenceState?.genome,referenceState?.chrom,referenceState?.start,referenceState?.reference,assembly]);
  const referenceKey=useMemo(()=>JSON.stringify(reference),[reference]);
  // An opaque memoized identity preserves every former invalidation input
  // without copying/escaping the complete multi-megabyte source on each render.
  const inputKey=useMemo(()=>({}),[workspaceId,revision,text,resolvedFormat,name,assembly,state.chrom,contigsKey,minimumsKey,resolvedFormat==='vcf'?referenceKey:null]);
  const presentation=useMemo(()=>importSourcePresentation(text),[text]);
  const preview=prepared?.key===inputKey?prepared.result:null;
  const destination=importDestinationPresentation({format:resolvedFormat,preview,context:preview?prepared.context:null,workspaceId,revision});
  useEffect(()=>setReviewPage(0),[inputKey]);
  useEffect(() => () => {epoch.current++;fileEpoch.current++;controller.current?.abort();}, []);
  useEffect(()=>{controller.current?.abort();epoch.current++;setPrepared(null);setParseError('');setParsing(false);if(!resolvedFormat||!text.trim())return;scheduled.current=setTimeout(()=>inspect(),300);return()=>{clearTimeout(scheduled.current);controller.current?.abort();epoch.current++;};},[inputKey]);
  async function inspect() {
    if(!resolvedFormat)return;clearTimeout(scheduled.current);controller.current?.abort();const generation=++epoch.current;controller.current = new AbortController();setPrepared(null);setParseError('');setParsing(true);
    try { if(assembly==='custom'&&!customBaseline&&!['fasta','project'].includes(resolvedFormat))throw new Error('Original custom baseline unavailable. Choose unresolved assembly explicitly.');const minimums=assembly==='custom'?JSON.parse(minimumsKey):undefined;const result=await parseImportInWorker(text, { format:resolvedFormat, assembly, allowUnresolved:!assembly, name, contigs:assembly?JSON.parse(contigsKey):undefined,minimums,reference:resolvedFormat==='vcf'?reference:null }, { signal: controller.current.signal });const context=await createImportContext({workspaceId,revision,assembly,contigs:JSON.parse(contigsKey),minimums,format:resolvedFormat,name,text,reference});if(generation===epoch.current)setPrepared({key:inputKey,result,context}); }
    catch (error) { if(generation===epoch.current&&error.name!=="AbortError")setParseError(error.message); }
    finally { if(generation===epoch.current)setParsing(false); }
  }
async function readFile(file){if(!file)return;onInputIntent?.();const generation=++fileEpoch.current;clearTimeout(scheduled.current);epoch.current++;controller.current?.abort();setPrepared(null);setParsing(false);try{if(file.size>ARCHIVE_LIMITS.bytes){onError('Project archive limit is 32 MB; other imports are limited to 10 MB.');return;}if(file.size>10_000_000&&format!=='project'){const prefix=await file.slice(0,4096).text();if(generation!==fileEpoch.current)return;if(format!=='auto'||!/^\s*\{/.test(prefix)||!prefix.includes('biolens-project')){onError('Import limit is 10 MB; choose Project for a supported coherent archive.');return;}}const content=await file.text();if(generation===fileEpoch.current){if(content===text)inspect();else setText(content);}}catch(error){if(generation===fileEpoch.current)onError(error.message);}}
  function replaceText(value){onInputIntent?.();fileEpoch.current++;setText(value);}
  function clearSource(){if(fileInput.current)fileInput.current.value='';replaceText('');}
  function downloadOriginal(){
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='biolens-original-import.txt';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="import-preview" aria-label="Import staging area" onDragOver={event=>{event.preventDefault();}} onDrop={event=>{event.preventDefault();if(saving)return;const files=event.dataTransfer.files;if(files.length>1){onError('Drop one file at a time; records within a file remain separate.');return;}if(files.length)readFile(files[0]);else replaceText(event.dataTransfer.getData('text/plain'));}}><label>Format <select aria-label="Import format" disabled={saving} value={format} onChange={e => {onInputIntent?.();setFormat(e.target.value);}}><option value="auto">Detect from content</option>{["fasta", "bed", "gff3", "gtf", "vcf", "project"].map(f => <option key={f} value={f}>{f.toUpperCase()}</option>)}</select></label>
    <p role="status">{format==='auto'?`${detection.status}${resolvedFormat?` · ${resolvedFormat.toUpperCase()}`:''}: ${detection.reason}`:`Explicit ${format.toUpperCase()} parser; automatic detection will not replace your choice.`} Drop or paste to stage; use the final action to import the previewed data.</p>
    <p aria-label="Import destination">{destination.summary}</p>
    <label>Interval assembly <select aria-label="Import assembly" disabled={saving} value={assemblyMode} onChange={e=>{onInputIntent?.();setAssemblyMode(e.target.value);}}><option value="displayed">Displayed assembly: {state.genome}</option><option value="unresolved">Unknown assembly — retain unmapped</option></select></label>
    {!assembly&&<p>All accepted records are retained, but cannot be displayed or interpreted at genomic locations until their assembly is resolved.</p>}
    {assembly==='custom'&&<p>{customBaseline?`Custom intervals use original baseline [${customBaseline.start}, ${customBaseline.end}), not edited DNA coordinates.`:'Original custom baseline unavailable; select unknown assembly to retain unmapped records.'}</p>}
    <input aria-label="Import name" disabled={saving} value={name} onChange={e => {onInputIntent?.();setName(e.target.value);}}/>
    <input ref={fileInput} aria-label="Choose import file" disabled={saving} type="file" accept=".fa,.fasta,.bed,.gff,.gff3,.gtf,.vcf,.json" onChange={e=>readFile(e.target.files?.[0])}/>
    <textarea aria-label="Import content" disabled={saving} readOnly={presentation.bounded} rows={8} wrap={presentation.bounded?'off':'soft'} value={presentation.displayText} onChange={e=>{if(!presentation.bounded)replaceText(e.target.value);}} placeholder="Paste sequence, intervals, gene features or a BioLens project"/>
    {presentation.bounded&&<p role="status">Read-only prefix: showing {presentation.displayText.length.toLocaleString()} of {presentation.characters.toLocaleString()} characters ({presentation.bytes.toLocaleString()} UTF-8 bytes). The complete original source is retained for validation and import; this prefix is not an editable replacement. Choose another file or clear the source to replace it. <button disabled={saving} onClick={downloadOriginal}>Download complete original import source</button><button disabled={saving} onClick={clearSource}>Clear import source</button></p>}
    <button disabled={parsing||!resolvedFormat||!text.trim()||saving} onClick={inspect}>{parsing ? "Parsing import…" : "Preview import"}</button>{parsing && <button onClick={() => {epoch.current++;controller.current.abort();setParsing(false);}}>Cancel parsing</button>}
    {parseError&&<p role="alert">{parseError} Original input is unchanged; correct it before importing.</p>}
    {preview && <div role="status"><p>{preview.sequences ? `${preview.sequences.length} sequence(s), ${preview.sequences.reduce((n,s) => n + s.sequence.length, 0)} bases; each becomes a custom workspace.` : preview.records ? `${preview.recordCount??preview.records.length} intervals${preview.vcfDataset?` (${preview.records.length} previewed; complete original VCF retained)`:''} · ${preview.assembly||'Assembly unresolved — unmapped'} · ${preview.sourceConvention} converted to [start,end).` : "Project bundle: sequence, annotations, saved views and document history."}</p>{preview.warnings.map(w => <p key={w}>{w}</p>)}
      {preview.sequences&&<FastaRecordInventory records={preview.sequences} owner={inputKey} pending={saving}/>}
      {preview.format==='vcf'&&<p>Variant evidence only: importing does not change working DNA. Samples: {preview.samples?.join(', ')||'none declared'}. Genotypes and haplotype phase remain separate from transcript reading-frame phase; unresolved alleles require review.</p>}
{preview.format==='vcf'&&<section aria-label="VCF reference review"><p>{reference?`REF checks use original ${reference.genome} ${reference.chrom} [${reference.start}, ${reference.start+reference.sequence.length}) only, not edited DNA. Other contigs or uncovered records are unevaluated.`:'No matching immutable reference baseline available; REF checks are unevaluated.'}</p><ul>{preview.variants.slice(reviewPage*50,(reviewPage+1)*50).map((variant,index)=><li key={index}>{variant.chrom}:{variant.start+1} REF {variant.reference} · {variant.genotype.sample||'no sample'} · {variant.referenceCheck.status}: {variant.referenceCheck.reason}</li>)}</ul>{preview.variants.length>50&&<p>Page {reviewPage+1} of {Math.ceil(preview.variants.length/50)} · {preview.variants.length} previewed sample-variant checks of {preview.variantCount??preview.variants.length}. {preview.vcfDataset?'Complete checks are reproducible from the retained original VCF and immutable reference baseline.':'All checks remain in imported records.'} <button disabled={reviewPage===0} onClick={()=>setReviewPage(p=>p-1)}>Previous REF checks</button><button disabled={(reviewPage+1)*50>=preview.variants.length} onClick={()=>setReviewPage(p=>p+1)}>Next REF checks</button></p>}</section>}
      <button data-import-confirm="true" disabled={saving} onClick={async () => { if(savingRef.current||pending)return;savingRef.current=true;setSaving(true); try { await onImport({ format:resolvedFormat, text, name, preview, context:prepared.context }); } catch(error) { onError(error.message); } finally { savingRef.current=false;setSaving(false); } }}>{destination.action}</button></div>}
  </section>;
}

function FastaRecordInventory({records,owner,pending}){
 const identity=useMemo(()=>({}),[owner,records]),[position,setPosition]=useState(()=>({owner:identity,page:0}));
 const last=Math.max(0,Math.ceil(records.length/50)-1),page=position.owner===identity?Math.min(position.page,last):0,start=page*50;
 const token=useMemo(()=>({}),[identity,pending]),committed=useRef(null);
 useLayoutEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 useLayoutEffect(()=>{if(position.owner!==identity||position.page!==page)setPosition({owner:identity,page});},[identity,page,position]);
 const move=next=>{if(pending||committed.current!==token||!Number.isSafeInteger(next)||next<0||next>last)return;setPosition({owner:identity,page:next});};
 return <section aria-label="FASTA record inventory">
  <p>All {records.length} named FASTA {records.length===1?'record will create 1 separate custom workspace':`records will create ${records.length} separate custom workspaces`}.</p>
  <p>Showing {records.length?start+1:0}–{Math.min(start+50,records.length)} of {records.length} named records. Page {page+1} of {last+1}.</p>
  <ol start={start+1}>{records.slice(start,start+50).map((record,index)=><li key={record.id} style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>Record {start+index+1} · {record.id} · {record.sequence.length} bases{record.description?` · ${record.description}`:''}</li>)}</ol>
  <button type="button" disabled={pending||page===0} onClick={()=>move(page-1)}>Previous FASTA records</button><button type="button" disabled={pending||page>=last} onClick={()=>move(page+1)}>Next FASTA records</button>
 </section>;
}
