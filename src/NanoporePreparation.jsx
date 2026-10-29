import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {useOwnedPreparationFields} from './use-owned-preparation-fields.js';
import {readNanoporePreparation,patchNanoporePreparationField,prepareNanoporeDeletion,nanoporeHumanTarget,nanoporeDeclaredLength,nanoporeHypothesisKinds} from '../shared/nanopore-preparation-fields.js';

const policyLabels={sequence_all:'Sequence all',random:'Random acceptance',target_intervals:'Target intervals',breakpoint:'Breakpoint proximity',coverage:'Coverage balance',sitewise:'Sitewise uncertainty',sv_information:'Structural-variant information'};
const hypothesisNumbers=[['prior','Prior weight'],['allele_fraction','Allele fraction'],['uncertainty','Model uncertainty width'],['confidence','Declared confidence metadata (unused in web inference)']];
const hypothesisHints={prior:'When omitted: 1. Supplied priors are relative weights; the model normalizes them.',allele_fraction:'When omitted: 1.',uncertainty:'When omitted: 0. Current channel uses max(1, uncertainty).',confidence:'When omitted: 1. Declared metadata; no current web inference effect.'};
const appendField={key:'$append'},deleteField={key:'$delete'};
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function short(value){if(typeof value!=='string'&&typeof value!=='number')return 'Advanced value';const text=String(value);return text.length>120?text.slice(0,120)+'…':text;}

export default function NanoporePreparation({input,owner,sourceContext,readOnly=false,onChange,onExport,registerPreparationGuard,onDraftStateChange}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null),scope=useMemo(()=>({}),[epoch,owner,sourceKey,readOnly]),token=useMemo(()=>({}),[scope,input]);
 const committed=useRef(null),delivery=useRef(null),expectedInput=useRef(null),expandedRef=useRef(null),appendRef=useRef(null),reviewRef=useRef(null),appendComposing=useRef(new Set()),truthComposition=useRef(null);
 const [expanded,setExpanded]=useState(null),[adding,setAdding]=useState(null),[review,setReview]=useState(null),[pages,setPages]=useState(null),[message,setMessage]=useState(null);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 useInsertionEffect(()=>{const captured={token,onChange,onExport};delivery.current=captured;return()=>{if(delivery.current===captured)delivery.current=null;};},[token,onChange,onExport]);
 const current=()=>committed.current===token&&workspaceFieldStore.actorAvailable(sourceContext?.actorId)&&workspaceFieldStore.actorVersion()===epoch&&JSON.stringify(sourceContext??null)===sourceKey;
 const deliver=text=>{
  if(!current()||readOnly||delivery.current?.token!==token)return false;
  const captured={scope,text};expectedInput.current=captured;
  const accepted=delivery.current.onChange?.(text);
  if(accepted===false&&expectedInput.current===captured)expectedInput.current=null;
  return accepted;
 };
 const fields=useOwnedPreparationFields({input,owner,sourceContext,readOnly:readOnly||!onChange,onChange:deliver,registerPreparationGuard,onDraftStateChange,readFields:readNanoporePreparation,patchField:patchNanoporePreparationField});
 const editable=!readOnly&&typeof onChange==='function';
 const model=fields.model,rows=model.hypotheses.rows,length=nanoporeDeclaredLength(model),available=workspaceFieldStore.actorAvailable(sourceContext?.actorId);
 const needsAppendTruth=!rows||model.truth?.effectiveIndex===null||model.truth?.effectiveIndex===undefined||model.truth.effectiveIndex<0||model.truth.effectiveIndex>=rows.length;
 const carries=expectedInput.current?.scope===scope&&expectedInput.current.text===input;
 const visible=record=>record?.scope===scope&&(record.input===input||carries);
 const open=visible(expanded)?expanded:null,newRow=visible(adding)?adding:null,pendingReview=visible(review)?review:null;
 useLayoutEffect(()=>{
  const own=expectedInput.current?.scope===scope&&expectedInput.current.text===input;
  if(own&&expandedRef.current?.scope===scope){const next={...expandedRef.current,input};expandedRef.current=next;setExpanded(next);}
  else{expandedRef.current=null;setExpanded(null);}
  appendRef.current=null;reviewRef.current=null;appendComposing.current=new Set();truthComposition.current=null;setAdding(null);setReview(null);expectedInput.current=null;
 },[scope,input]);
 const tell=text=>{if(current())setMessage({token,text});};
 const chooseRow=index=>{
  if(!current())return;
  if(editable&&!fields.isReady()){tell('Finish or revert preparation drafts before switching hypothesis details.');return;}
  const next={scope,input,index,identity:{}};expandedRef.current=next;setExpanded(next);
 };
 const rowCurrent=record=>current()&&expandedRef.current?.identity===record.identity&&expandedRef.current.index===record.index;
 const closeRow=record=>{if(!rowCurrent(record))return;if(editable&&!fields.isReady()){tell('Finish or revert preparation drafts before closing these details.');return;}expandedRef.current=null;setExpanded(null);};
 const beginDelete=index=>{
  if(!current()||!editable)return;
  if(!fields.isReady()){tell('Finish or revert preparation drafts before reviewing deletion.');return;}
  const result=prepareNanoporeDeletion(input,index);if(!result.ok){tell(result.error);return;}
  const next={scope,input,result,identity:{}};reviewRef.current=next;setReview(next);fields.change(deleteField,String(index));
 };
 const cancelDelete=record=>{if(!current()||reviewRef.current!==record)return;fields.revert(deleteField);reviewRef.current=null;setReview(null);};
 const confirmDelete=record=>{
  if(!current()||!editable||reviewRef.current!==record||record.result.review.originalInput!==input)return;
  if(!fields.canCommitAlone(deleteField)){tell('Finish other preparation drafts before confirming this deletion.');return;}
  if(fields.commit(deleteField)){expandedRef.current=null;setExpanded(null);reviewRef.current=null;setReview(null);}
 };
 const beginAdd=()=>{
  if(!current()||!editable)return;
  if(!fields.isReady()){tell('Finish or revert preparation drafts before adding a hypothesis.');return;}
  if(model.hypotheses.provided&&!rows){tell('Review the supplied hypothesis value in Advanced JSON before replacing its shape.');return;}
  const values={kind:'',target:'',prior:'',allele_fraction:'',uncertainty:'',confidence:'',evidence_types:'',explicitTruth:''};
  const next={scope,input,values,initialTruth:values.explicitTruth,identity:{}};appendRef.current=next;appendComposing.current=new Set();truthComposition.current=null;setAdding(next);fields.change(appendField,JSON.stringify(values));
 };
 const changeAdd=(record,key,value)=>{
  if(!current()||!editable||appendRef.current?.identity!==record.identity)return;
  const next={...appendRef.current,values:{...appendRef.current.values,[key]:value}};appendRef.current=next;setAdding(next);fields.change(appendField,JSON.stringify(next.values));
 };
 const truthCurrent=(record,continuation=false)=>{
  const pending=truthComposition.current,latest=appendRef.current;
  return current()&&editable&&needsAppendTruth&&!!record&&latest?.identity===record.identity&&(latest===record||continuation&&pending?.start===record&&pending.identity===record.identity&&latest.truthComposition===pending.id);
 };
 const changeTruth=(record,value,marked=false)=>{
  if(!truthCurrent(record,true)||marked&&!truthComposition.current)return;
  const latest=appendRef.current,next={...latest,truthError:null,values:{...latest.values,explicitTruth:value}};appendRef.current=next;setAdding(next);fields.change(appendField,JSON.stringify(next.values));
 };
 const composeTruth=(record,starting)=>{
  if(starting){
   if(!truthCurrent(record))return;
   const pending={identity:record.identity,start:record,id:{}};truthComposition.current=pending;appendComposing.current.add('explicitTruth');const next={...record,truthComposition:pending.id};appendRef.current=next;setAdding(next);
  }else{
   const pending=truthComposition.current;if(!pending||!truthCurrent(record,true)||appendRef.current.truthComposition!==pending.id)return;
   truthComposition.current=null;appendComposing.current.delete('explicitTruth');const next={...appendRef.current};delete next.truthComposition;appendRef.current=next;setAdding(next);
  }
 };
 const truthKey=(record,event)=>{
  if(!truthCurrent(record)||event.defaultPrevented||event.target!==event.currentTarget||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.nativeEvent?.keyCode===229||appendComposing.current.has('explicitTruth')||!['Enter','Escape'].includes(event.key))return;
  event.preventDefault();event.stopPropagation();
  if(event.key==='Escape'){changeTruth(record,record.truthPrepared??record.initialTruth??'');return;}
  const raw=record.values.explicitTruth,value=Number(raw),valid=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())&&Number.isSafeInteger(value)&&value>=0&&value<=count;
  const next=valid?{...record,truthPrepared:raw,truthError:null}:{...record,truthError:`Choose an explicit whole evaluator truth index from 0 to ${count}. No hypothesis was added.`};appendRef.current=next;setAdding(next);
 };
 const cancelAdd=record=>{if(!current()||appendRef.current!==record)return;fields.revert(appendField);appendRef.current=null;appendComposing.current=new Set();truthComposition.current=null;setAdding(null);};
 const confirmAdd=record=>{
  if(!current()||!editable||appendRef.current!==record)return;
  if(appendComposing.current.size){tell('Finish native composition before adding the reviewed hypothesis.');return;}
  if(!fields.canCommitAlone(appendField)){tell('Finish other preparation drafts before adding this hypothesis.');return;}
  if(fields.commit(appendField)){appendRef.current=null;setAdding(null);}
 };
 const exportOriginal=()=>{
  if(!current()||delivery.current?.token!==token||typeof input!=='string')return;
  const failed=()=>tell('Original input could not be exported. Retry export or copy Advanced JSON.');
  try{Promise.resolve(delivery.current.onExport?.(input)).catch(failed);}catch{failed();}
 };
 const count=rows?.length??0,lastPage=Math.max(0,Math.ceil(count/50)-1),page=pages?.owner===token?Math.min(lastPage,pages.page):0;
 const indices=rows?Array.from({length:Math.min(50,Math.max(0,count-page*50))},(_,i)=>page*50+i):[];
 if(open&&rows&&rows[open.index]!==undefined&&!indices.includes(open.index))indices.push(open.index);
 const move=next=>{if(current())setPages({owner:token,page:Math.max(0,Math.min(lastPage,next))});};
 const configInput=field=><label key={field.key}>{field.label} ({field.unit})<input type="text" inputMode="decimal" data-nanopore-field={field.key} aria-label={field.label} value={fields.valueFor(field)} readOnly={!editable||field.advancedOnly} disabled={!available}
  onChange={event=>fields.change(field,event.target.value)} onBlur={()=>fields.commit(field)} onKeyDown={event=>fields.keyDown(event,field)} onCompositionStart={()=>fields.compositionStart(field)} onCompositionEnd={()=>fields.compositionEnd(field)}/>
  <small>{field.advancedOnly?'Advanced seed preserved; edit its representation in Advanced JSON.':`Producer default when omitted: ${field.defaultHint}. Omission is unchanged.`}</small>{fields.errorFor(field)&&<span role="alert">{fields.errorFor(field)}</span>}</label>;
 const policyField={key:'$policy',provided:model.policy?.provided,value:model.policy?.value},truthField={key:'$truth',provided:model.truth?.provided,value:model.truth?.representation==='scalar'?model.truth.value:undefined,advancedOnly:model.truth?.representation==='advanced'};
 const chooseTruth=index=>{if(!current()||!editable)return;const field={...truthField,advancedOnly:false};fields.change(field,String(index));fields.commit(field);};
 const selectedRow=open&&object(rows?.[open.index])?rows[open.index]:null;
 const evidenceText=useMemo(()=>selectedRow&&Object.hasOwn(selectedRow,'evidence_types')?JSON.stringify(selectedRow.evidence_types):'',[selectedRow]);
 return <section className="nanopore-preparation" aria-label="Nanopore preparation" style={{minWidth:0,maxWidth:'100%'}}>
  <h4>Prepare synthetic nanopore experiment</h4>
  {!available?<p role="status">Verified account unavailable. Original input inspection is paused.</p>:!model.ok?<p role="status">Preparation unavailable: {model.error} Original Advanced JSON remains editable.</p>:<>
   <p>These assumptions describe a synthetic chromosome, not the opened DNA. Preparation does not run or apply the model. Unknown fields and omissions stay in Advanced JSON.</p>
   <fieldset><legend>Simulation parameters</legend>{model.fields.filter(field=>['genome_size','pores','duration','prefix','error','threshold'].includes(field.key)).map(configInput)}<details><summary>More simulation parameters</summary>{model.fields.filter(field=>!['genome_size','pores','duration','prefix','error','threshold'].includes(field.key)).map(configInput)}</details></fieldset>
   <label>Sampling policy<select data-nanopore-field="$policy" value={model.policy.provided?(typeof model.policy.value==='string'?model.policy.value:'__advanced_policy__'):''} disabled={!editable} onChange={event=>{fields.change(policyField,event.target.value);fields.commit(policyField);}}><option value="">Omitted — producer uses structural-variant information</option>{model.policy.provided&&!model.policy.choices.includes(model.policy.value)&&<option value={typeof model.policy.value==='string'?model.policy.value:'__advanced_policy__'}>Advanced value retained</option>}{model.policy.choices.map(value=><option key={value} value={value}>{policyLabels[value]}</option>)}</select></label>
   <label>Evaluator truth (original index, zero-based)<input type="text" inputMode="numeric" data-nanopore-field="$truth" value={fields.valueFor(truthField)} readOnly={!editable||truthField.advancedOnly} onChange={event=>fields.change(truthField,event.target.value)} onBlur={()=>fields.commit(truthField)} onKeyDown={event=>fields.keyDown(event,truthField)} onCompositionStart={()=>fields.compositionStart(truthField)} onCompositionEnd={()=>fields.compositionEnd(truthField)}/></label>
   <small>{model.truth.provided?model.truth.representation==='advanced'?'Advanced truth representation retained. Choose an explicit original row before deletion.':'Supplied evaluator truth; this is not an inferred best hypothesis.':'Omitted — producer uses index 1. No hypothesis has been generated or selected by this form.'}</small>{model.truth.error&&<p role="status">{model.truth.error}</p>}{fields.errorFor(truthField)&&<p role="alert">{fields.errorFor(truthField)}</p>}
   <h5>Original hypothesis rows</h5>{!model.hypotheses.provided?<p>Hypotheses omitted. Producer defaults are not materialized here.</p>:!rows?<p role="status">Supplied hypothesis value is not an array; review Advanced JSON.</p>:<p>{count} supplied rows · {count?page*50+1:0}–{Math.min(count,(page+1)*50)} shown in original order.</p>}
   <button type="button" data-nanopore-action="previous" disabled={page===0} onClick={()=>move(page-1)}>Previous hypotheses</button><button type="button" data-nanopore-action="next" disabled={page>=lastPage} onClick={()=>move(page+1)}>Next hypotheses</button>
   <div style={{maxWidth:'100%',overflowX:'auto'}}>{indices.map(index=>{
    const row=rows[index],record=open?.index===index?open:null,target=nanoporeHumanTarget(row,length),trueRow=model.truth.effectiveIndex===index;
    const hypothesisField=(key,value=row?.[key],advancedOnly=false)=>({key:`$hyp:${index}:${key}`,provided:object(row)&&Object.hasOwn(row,key),value,advancedOnly});
    const targetField={key:`$target:${index}`,provided:true,value:target??'',advancedOnly:target===null};
    const edit=(field,value)=>{if(record&&rowCurrent(record))fields.change(field,value);},commit=field=>{if(record&&rowCurrent(record))fields.commit(field);};
    const scalar=(field,label)=> <label key={field.key}>{label}<input type="text" data-nanopore-field={field.key} value={fields.valueFor(field)} readOnly={!editable||field.advancedOnly} onChange={event=>edit(field,event.target.value)} onBlur={()=>commit(field)} onKeyDown={event=>{if(record&&rowCurrent(record))fields.keyDown(event,field);}} onCompositionStart={()=>{if(record&&rowCurrent(record))fields.compositionStart(field);}} onCompositionEnd={()=>{if(record&&rowCurrent(record))fields.compositionEnd(field);}}/>{field.advancedOnly&&<small>Original advanced value preserved in Advanced JSON.</small>}{fields.errorFor(field)&&<span role="alert">{fields.errorFor(field)}</span>}</label>;
    return <article key={index} data-nanopore-row={index}><strong>Row {index+1} · index {index} · {object(row)?short(row.kind):'Unsupported row shape'}</strong><span> · {target??'Advanced coordinate representation'}{trueRow?model.truth.provided?' · evaluator truth':' · producer default truth (omitted)':''}</span>
     <button type="button" data-nanopore-action={`edit:${index}`} onClick={()=>chooseRow(index)}>Inspect / edit hypothesis</button><button type="button" disabled={!editable} data-nanopore-action={`truth:${index}`} onClick={()=>chooseTruth(index)}>Use row {index+1} as evaluator truth</button><button type="button" disabled={!editable} data-nanopore-action={`delete:${index}`} onClick={()=>beginDelete(index)}>Review deletion</button>
     {record&&object(row)&&<div><button type="button" onClick={()=>closeRow(record)}>Close hypothesis details</button>{index<page*50||index>page*50+49?<p>Open details retained outside the current page.</p>:null}
      <label>Structural-variant kind<select data-nanopore-field={`$hyp:${index}:kind`} value={typeof row.kind==='string'?row.kind:'__advanced_kind__'} disabled={!editable} onChange={event=>{const field=hypothesisField('kind');edit(field,event.target.value);commit(field);}}>{!nanoporeHypothesisKinds.includes(row.kind)&&<option value={typeof row.kind==='string'?row.kind:'__advanced_kind__'}>Advanced kind retained</option>}{nanoporeHypothesisKinds.map(kind=><option key={kind} value={kind}>{kind}</option>)}</select></label>
      {scalar(targetField,'Synthetic target (1-based interval or boundary:N)')}{target===null&&<p>Original advanced coordinates are retained in Advanced JSON. Other supported fields can still be edited; no current-reference mapping is inferred.</p>}
      {hypothesisNumbers.map(([key,label])=><React.Fragment key={key}>{scalar(hypothesisField(key,row[key],Object.hasOwn(row,key)&&(typeof row[key]!=='number'||!Number.isFinite(row[key]))),label)}<small>{hypothesisHints[key]} No default is written by this form.</small></React.Fragment>)}
      {scalar(hypothesisField('evidence_types',evidenceText,Object.hasOwn(row,'evidence_types')&&(!Array.isArray(row.evidence_types)||row.evidence_types.some(value=>typeof value!=='string'))),'Declared evidence labels (JSON string array; unused by web inference)')}
     </div>}
    </article>;
   })}</div>
   <button type="button" disabled={!editable} data-nanopore-action="add" onClick={beginAdd}>Add explicit hypothesis</button>
   {newRow&&<fieldset><legend>New hypothesis — no default row is created</legend><label>Kind<select data-nanopore-field="$new:kind" value={newRow.values.kind} onChange={event=>changeAdd(newRow,'kind',event.target.value)}><option value="">Choose kind</option>{nanoporeHypothesisKinds.map(kind=><option key={kind} value={kind}>{kind}</option>)}</select></label>
    {['target','prior','allele_fraction','uncertainty','confidence','evidence_types'].map(key=><label key={key}>{key==='target'?'Target (1-based interval or boundary:N)':key==='evidence_types'?'Declared evidence metadata (JSON string array; optional)':`${key} (optional; omitted remains omitted)`}<input type="text" data-nanopore-field={`$new:${key}`} value={newRow.values[key]} onChange={event=>changeAdd(newRow,key,event.target.value)} onCompositionStart={()=>{if(current()&&appendRef.current?.identity===newRow.identity)appendComposing.current.add(key);}} onCompositionEnd={()=>{if(current()&&appendRef.current?.identity===newRow.identity)appendComposing.current.delete(key);}} onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented&&!event.isComposing&&!event.nativeEvent?.isComposing&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey&&event.target===event.currentTarget){event.preventDefault();event.stopPropagation();cancelAdd(newRow);}}}/></label>)}
    {needsAppendTruth&&<label>Explicit evaluator truth for the resulting set (index 0–{count})<input type="text" inputMode="numeric" data-nanopore-field="$new:explicitTruth" value={newRow.values.explicitTruth} onChange={event=>changeTruth(newRow,event.target.value,event.isComposing||event.nativeEvent?.isComposing)} onCompositionStart={()=>composeTruth(newRow,true)} onCompositionEnd={()=>composeTruth(newRow,false)} onKeyDown={event=>truthKey(newRow,event)}/><small>Enter prepares only this truth index locally. Escape restores its last prepared or initial explicit value. Add reviewed hypothesis remains a separate action.</small>{newRow.truthPrepared!==undefined&&<span role="status">Evaluator truth prepared locally; no hypothesis added: {newRow.truthPrepared}</span>}{newRow.truthError&&<span role="alert">{newRow.truthError}</span>}</label>}
    {fields.errorFor(appendField)&&<p role="alert">{fields.errorFor(appendField)}</p>}<button type="button" data-nanopore-action="confirm-add" onClick={()=>confirmAdd(newRow)}>Add reviewed hypothesis</button><button type="button" data-nanopore-action="cancel-add" onClick={()=>cancelAdd(newRow)}>Cancel new hypothesis</button>
   </fieldset>}
   {pendingReview&&<fieldset><legend>Confirm original-row deletion</legend><p>{pendingReview.result.review.message} Other original rows and unknown data are retained. This does not run the model.</p><button type="button" data-nanopore-action="confirm-delete" onClick={()=>confirmDelete(pendingReview)}>Confirm deletion and truth update</button><button type="button" data-nanopore-action="cancel-delete" onClick={()=>cancelDelete(pendingReview)}>Cancel deletion</button></fieldset>}
   {fields.dirty&&<p role="status">Finish or cancel preparation drafts before a new Run. Enter commits a field; Escape reverts its local draft.</p>}
   {model.limitations.map(text=><p key={text}>{text}</p>)}
  </>}
  {available&&<button type="button" data-nanopore-action="export" disabled={!onExport||typeof input!=='string'} onClick={exportOriginal}>Export original nanopore input</button>}
  {message?.token===token&&<p role="status">{message.text}</p>}
 </section>;
}
