import React,{useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {inspectTrainingInput,trainingPreviewPage} from '../shared/training-input-preview.js';
import {workspaceFieldStore} from './workspace-field-owner.js';

export default function TrainingDatasetPreview({config,actorId,owner,sourceContext,readOnly=false}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const [open,setOpen]=useState(false),[pages,setPages]=useState(null),[selected,setSelected]=useState(null);
 const sourceKey=JSON.stringify(sourceContext??null);
 const available=typeof actorId==='string'&&actorId.length>0&&workspaceFieldStore.actorAvailable(actorId);
 const lifetime=useMemo(()=>({}),[epoch,actorId,owner,sourceKey,readOnly,config,open]);
 const committed=useRef(null);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 const owns=()=>committed.current===lifetime&&workspaceFieldStore.actorVersion()===epoch&&workspaceFieldStore.actorAvailable(actorId)&&JSON.stringify(sourceContext??null)===sourceKey;
 const model=useMemo(()=>open&&available?inspectTrainingInput(config):null,[open,available,config,lifetime]);
 const pageValues=pages?.owner===lifetime?pages.values:{};
 const views=useMemo(()=>model?.config?['pairs','validationPairs'].map(key=>({key,...trainingPreviewPage(model,key,pageValues[key])})):[],[model,pages,lifetime]);
 const hasChosen=selected?.owner===lifetime,chosen=hasChosen?selected.original:null;
 const originalText=useMemo(()=>hasChosen?JSON.stringify(chosen,null,2):'',[chosen,hasChosen]);
 function move(key,page){if(!owns()||!open)return;setSelected(null);setPages(previous=>({owner:lifetime,values:{...(previous?.owner===lifetime?previous.values:{}),[key]:page}}));}
 if(!available)return <p role="status">Training dataset preview is unavailable until its owning account is verified.</p>;
 return <details aria-label="Training dataset preview" open={open} onToggle={event=>{if(event.target!==event.currentTarget||!owns())return;setOpen(event.currentTarget.open);}}>
  <summary>Review training and validation pairs</summary>
  {model&&<>
   <p>Supplied JSON inspection · workspace {sourceContext?.workspaceId??'unspecified'} · {sourceContext?.history!=null?'historical snapshot':'current input'}{readOnly?' · read-only':''}. Experimental source provenance is not inferred from function/DNA text.</p>
   <p role={model.valid?'status':'alert'}>{model.reason} {model.config?`${model.checkedRows} supplied rows checked; ${model.invalidRows} invalid rows.`:'No dataset rows evaluated.'} Shape review is not biological validation or permission to train.</p>
   {model.issues.map((issue,index)=><p key={index}>{issue}</p>)}
   {views.map(view=><section key={view.key} aria-label={view.key==='pairs'?'Training pairs':'Validation pairs'}>
    <h4>{view.key==='pairs'?'Training pairs':'Validation pairs'} · {view.count??'count unavailable'}</h4>
    <p>{model.lists[view.key]?.state==='omitted'?'Field omitted.':model.lists[view.key]?.state==='server-empty-falsy'?'Explicit falsy value: existing server validation treats this as no validation rows.':model.lists[view.key]?.state==='malformed'?'Malformed list; inspect original JSON.':'Original supplied array.'} {view.pageCount?`Page ${view.page+1} of ${view.pageCount}; at most 25 rows mounted.`:'No rows to display.'}</p>
    {view.pageCount>1&&<div><button type="button" aria-label={`Previous ${view.key} page`} disabled={view.page===0} onClick={()=>move(view.key,view.page-1)}>Previous</button><button type="button" aria-label={`Next ${view.key} page`} disabled={view.page+1>=view.pageCount} onClick={()=>move(view.key,view.page+1)}>Next</button></div>}
    <ol start={view.page*25+1}>{view.rows.map(row=><li key={row.ordinal} data-training-row={view.key} data-original-ordinal={row.ordinal}>
     <p>Function: {typeof row.original?.function==='string'?row.original.function.slice(0,160):'not a string'}{row.original?.function?.length>160?'… (first 160 characters)':''}</p>
     <code>{typeof row.original?.dna==='string'?row.original.dna.slice(0,80):'DNA is not a string'}</code><p>Raw DNA length: {typeof row.original?.dna==='string'?row.original.dna.length:'unavailable'}; first 80 characters shown at most.</p>
     {row.issues.map((issue,index)=><p key={index}>{issue}</p>)}
     <button type="button" aria-label={`Inspect ${view.key} row ${row.ordinal}`} onClick={()=>{if(owns()&&open)setSelected({owner:lifetime,original:row.original});}}>Inspect original pair</button>
    </li>)}</ol>
   </section>)}
   {hasChosen&&<section aria-label="Original parsed training pair"><p>Parsed original row: {originalText.length} UTF-16 characters; {Math.min(8192,originalText.length)} shown. The full original JSON remains in the advanced editor and Export dataset.</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{originalText.slice(0,8192)}</pre></section>}
   <p>This preview does not modify the original Training configuration &amp; function/DNA pairs JSON. Export dataset retains its full original text. Run, policy creation and consent remain separate explicit controls.</p>
  </>}
 </details>;
}
