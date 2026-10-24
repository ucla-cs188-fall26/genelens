import React,{useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {projectTissuePreparation} from '../shared/tissue-preparation-presentation.js';

const sections=[
 {key:'candidateGenes',label:'Candidate genes',columns:['gene','prior','clinical_weight','abnormality','min_reads','transcript_abundance']},
 {key:'tissues',label:'Tissue options',columns:['name','feasible','invasiveness','collection_cost','preparation_cost','clinical_risk','turnaround']},
 {key:'expression',label:'Expression observations',columns:['gene','tissue','median_TPM','expression_variability','source']}
];
const labels={budget:'Budget (model cost units)',max_tissues:'Maximum tissue count',max_invasiveness:'Maximum invasiveness (model units)',max_turnaround:'Maximum turnaround (model units)'};
function cell(value){
 if(value===undefined)return 'Omitted';
 if(value===null)return 'Explicit null';
 if(typeof value==='object')return 'Advanced JSON value';
 const text=String(value);return text.length>160?`${text.slice(0,160)}… (${text.length} characters; full value in original JSON)`:text;
}
export default function TissuePreparationPreview({input,owner,sourceContext,readOnly=false,onExport}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null),token=useMemo(()=>({}),[epoch,input,owner,sourceKey,readOnly]),committed=useRef(null),delegate=useRef(null);
 const [pages,setPages]=useState(null),[failure,setFailure]=useState(null);
 const snapshot=useMemo(()=>projectTissuePreparation(input),[input]);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 useInsertionEffect(()=>{const captured={token,onExport};delegate.current=captured;return()=>{if(delegate.current===captured)delegate.current=null;};},[token,onExport]);
 const available=workspaceFieldStore.actorAvailable(sourceContext?.actorId);
 const current=()=>committed.current===token&&workspaceFieldStore.actorVersion()===epoch&&workspaceFieldStore.actorAvailable(sourceContext?.actorId)&&JSON.stringify(sourceContext??null)===sourceKey;
 const move=(key,next)=>{if(current())setPages(previous=>current()?{owner:token,values:{...(previous?.owner===token?previous.values:{}),[key]:next}}:previous);};
 const exportOriginal=()=>{
  if(!current()||delegate.current?.token!==token)return;
  const failed=()=>{if(current())setFailure({owner:token,message:'Original input could not be exported. Retry export or copy Advanced JSON.'});};
  try{Promise.resolve(delegate.current.onExport?.(input)).catch(failed);}catch{failed();}
 };
 return <section aria-label="Tissue preparation preview">
  <h4>Tissue &amp; depth preparation</h4>
  {!available?<p role="status">Verified account unavailable. Original input inspection is paused.</p>:snapshot.status!=='ready'?<p role="status">Preview unavailable: {snapshot.error} Original Advanced JSON is unchanged.</p>:<>
   <p>Supplied scenario assumptions, not an inference about the opened DNA. Config overrides patient fields. Preview only; existing model validation still runs on explicit Run.</p>
   <dl>{snapshot.effectiveFields.map(field=><React.Fragment key={field.key}><dt>{labels[field.key]}</dt><dd>{field.provided?cell(field.value):'Omitted; producer default not materialized'}{field.path&&<> · {field.path.join('.')}</>}{field.shadowedPaths.length>0&&<> · overrides {field.shadowedPaths.map(path=>path.join('.')).join(', ')}</>}</dd></React.Fragment>)}</dl>
   {sections.map(section=>{
    const data=snapshot.datasets[section.key],lastPage=Math.max(0,Math.ceil((data.count??0)/50)-1),page=pages?.owner===token?Math.min(lastPage,pages.values[section.key]??0):0;
    const rows=data.rows?.slice(page*50,page*50+50)||[];
    return <section key={section.key} aria-label={`Tissue ${section.key} rows`}>
     <h5>{section.label}</h5><p>{data.sourceLabel}{data.path&&<> · {data.path.join('.')}</>}</p>
     {data.status==='omitted'?<p>Not supplied. No default records have been created by this preview.</p>:data.status==='unavailable'?<p role="status">Supplied value is not an array. Original JSON remains available for review.</p>:<>
      <p>{data.count} supplied rows · {data.count?page*50+1:0}–{Math.min(data.count,(page+1)*50)} shown. Original order; no all-row validation claimed.</p>
      <table><thead><tr><th>Original row</th>{section.columns.map(key=><th key={key}>{key}</th>)}</tr></thead><tbody>{rows.map((row,index)=><tr key={page*50+index} data-tissue-row={`${section.key}:${page*50+index}`}><td>{page*50+index+1}</td>{section.columns.map(key=><td key={key}>{row&&typeof row==='object'&&!Array.isArray(row)?cell(row[key]):'Unavailable row shape'}</td>)}</tr>)}</tbody></table>
      <button type="button" aria-label={`Previous ${section.key} page`} disabled={page===0} onClick={()=>move(section.key,Math.max(0,page-1))}>Previous rows</button>
      <button type="button" aria-label={`Next ${section.key} page`} disabled={page>=lastPage} onClick={()=>move(section.key,Math.min(lastPage,page+1))}>Next rows</button>
     </>}
    </section>;
   })}
   {snapshot.limitations.map(text=><p key={text}>{text}</p>)}
  </>}
  {available&&<button type="button" disabled={!onExport} onClick={exportOriginal}>Export original tissue input</button>}
  {failure?.owner===token&&<p role="status">{failure.message}</p>}
 </section>;
}
