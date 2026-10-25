import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
import {readTissuePreparationInputFields,patchTissuePreparationField} from '../shared/tissue-preparation-fields.js';
import {useOwnedPreparationFields} from './use-owned-preparation-fields.js';
import {useOwnedFieldFocus} from './use-owned-field-focus.js';
import {readTissueCandidatePreparation,tissueCandidateFields,patchTissueCandidateField,prepareTissueCandidateRename,prepareTissueCandidateDeletion,appendTissueCandidate} from '../shared/tissue-candidate-preparation.js';
import {readTissueRowPreparation,tissueRowFields,patchTissueRowField,prepareTissueRowRename,prepareTissueRowDeletion,appendTissueRow} from '../shared/tissue-row-preparation.js';
import {readTissueExpressionPreparation,tissueExpressionFields,patchTissueExpressionField,prepareTissueExpressionIdentity,prepareTissueExpressionDeletion,appendTissueExpression} from '../shared/tissue-expression-preparation.js';

const sections=[
 {key:'candidateGenes',label:'Candidate genes',columns:['gene','prior','clinical_weight','abnormality','min_reads','transcript_abundance']},
 {key:'tissues',label:'Tissue options',columns:['name','feasible','invasiveness','collection_cost','preparation_cost','clinical_risk','turnaround']},
 {key:'expression',label:'Expression observations',columns:['gene','tissue','median_TPM','expression_variability','source']}
];
const labels={budget:'Budget (model cost units)',max_tissues:'Maximum tissue count',max_invasiveness:'Maximum invasiveness (model units)',max_turnaround:'Maximum turnaround (model units)'};
const readCompleteFields=input=>readTissuePreparationInputFields(input,{complete:true});
const patchCompleteField=(input,key,draft)=>patchTissuePreparationField(input,key,draft,{complete:true});
const datasets={
 candidate:{read:readTissueCandidatePreparation,fields:tissueCandidateFields,patch:patchTissueCandidateField,identity:(input,index,field,value)=>prepareTissueCandidateRename(input,index,value),remove:prepareTissueCandidateDeletion,append:appendTissueCandidate,identifiers:['gene'],attribute:'data-tissue-candidate-field'},
 tissue:{read:readTissueRowPreparation,fields:tissueRowFields,patch:patchTissueRowField,identity:(input,index,field,value)=>prepareTissueRowRename(input,index,value),remove:prepareTissueRowDeletion,append:appendTissueRow,identifiers:['name'],attribute:'data-tissue-option-field'},
 expression:{read:readTissueExpressionPreparation,fields:tissueExpressionFields,patch:patchTissueExpressionField,identity:prepareTissueExpressionIdentity,remove:prepareTissueExpressionDeletion,append:appendTissueExpression,identifiers:['gene','tissue'],attribute:'data-tissue-expression-field'}
};
const kindFor=record=>Object.hasOwn(datasets,record?.kind)?record.kind:'candidate';
const datasetTitle={candidate:'candidate genes',tissue:'tissue options',expression:'expression observations'};
const reviewTitle={candidate:'Candidate',tissue:'Tissue',expression:'Expression'};
function cell(value){
 if(value===undefined)return 'Omitted';
 if(value===null)return 'Explicit null';
 if(typeof value==='object')return 'Advanced JSON value';
 const text=String(value);return text.length>160?`${text.slice(0,160)}… (${text.length} characters; full value in original JSON)`:text;
}
export default function TissuePreparationPreview({input,owner,sourceContext,readOnly=false,onExport,onChange,readInputReceipt,isInputReceiptCurrent,writeCandidateInput,onCandidateInputIntent,registerPreparationGuard,onDraftStateChange}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
 const sourceKey=JSON.stringify(sourceContext??null),scope=useMemo(()=>({}),[epoch,owner,sourceKey,readOnly]),token=useMemo(()=>({}),[scope,input]),committed=useRef(null),delegate=useRef(null),committedScope=useRef(null);
 const [candidate,setCandidate]=useState(null),[candidateReview,setCandidateReview]=useState(null),[newCandidate,setNewCandidate]=useState(null),[candidateMessage,setCandidateMessage]=useState(null);
 const candidateRef=useRef(null),reviewRef=useRef(null),newRef=useRef(null),expectedOwn=useRef(null),writePermit=useRef(null),preparedWrite=useRef(null),serial=useRef(0),fieldChanges=useRef(new Map()),composing=useRef(new Set());
 const [candidateArrival,setCandidateArrival]=useState(null),candidateArrivalRef=useRef(null);
 const pendingField={key:'$candidate:apply'};
 const selection=candidate?.scope===scope&&(candidate.input===input||expectedOwn.current?.scope===scope&&expectedOwn.current.text===input)?candidate.index:null;
 const selectedKind=kindFor(candidate),newKind=kindFor(newCandidate?.record),reviewKind=kindFor(candidateReview?.record);
 const candidateModel=useMemo(()=>datasets[selectedKind].read(input,selection),[input,selection,selectedKind]);
 const scopeCurrent=()=>committedScope.current===scope&&workspaceFieldStore.actorVersion()===epoch&&workspaceFieldStore.actorAvailable(sourceContext?.actorId)&&JSON.stringify(sourceContext??null)===sourceKey;
 const receiptCurrent=receipt=>scopeCurrent()&&!readOnly&&typeof isInputReceiptCurrent==='function'&&isInputReceiptCurrent(receipt);
 const writable=record=>!!record&&record.scope===scope&&record.input===input&&receiptCurrent(record.receipt)&&typeof writeCandidateInput==='function';
 const tell=message=>{if(scopeCurrent())setCandidateMessage({scope,message});};
 const patchPrepared=(raw,key,draft)=>{
  const permit=writePermit.current,match=/^\$(candidate|tissue|expression):(\d+):([a-zA-Z_]+)$/.exec(key);
  if(match||key===pendingField.key){
   if(!permit||permit.field!==key||!writable(permit.record))return {ok:false,text:raw,error:'This row no longer matches the current input or editing permissions. Inspect the current row again.'};
   if(permit.review&&reviewRef.current!==permit.review)return {ok:false,text:raw,error:'This review is out of date. Prepare the change again.'};
   const review=permit.review;
   const kindMatches=match&&kindFor(permit.record)===match[1],adapter=kindMatches?datasets[match[1]]:null;
   const result=review&&review.field.key===key?review.result:adapter&&!adapter.identifiers.includes(match[3])?adapter.patch(raw,Number(match[2]),match[3],draft):{ok:false,text:raw,error:'Review the dataset change before confirmation.'};
   if(result.ok)preparedWrite.current={record:permit.record,text:result.text,key};
   return result;
  }
  if(reviewRef.current||newRef.current)return {ok:false,text:raw,error:'Finish or cancel the dataset draft/review before committing another field.'};
  if(candidateRef.current){
   if(!writable(candidateRef.current))return {ok:false,text:raw,error:'The input or editing permissions changed. Revert this row’s unapplied drafts before changing other fields.'};
   if(!permit||permit.field!==key||permit.record!==candidateRef.current)return {ok:false,text:raw,error:'Finish the current preparation intent before committing.'};
   const result=patchCompleteField(raw,key,draft);if(result.ok)preparedWrite.current={record:permit.record,text:result.text,key};return result;
  }
  return patchCompleteField(raw,key,draft);
 };
 const deliverPrepared=text=>{
  const prepared=preparedWrite.current;preparedWrite.current=null;
  if(!prepared)return onChange?.(text);
  if(prepared.text!==text||!writable(prepared.record))return false;
  expectedOwn.current={scope,text,identity:prepared.record.identity};
  let answer;
  try{answer=writeCandidateInput(text,prepared.record.receipt);}catch{expectedOwn.current=null;tell('The change could not be confirmed. Check the current input before trying again; it will not be retried automatically.');return false;}
  if(answer?.accepted!==true){expectedOwn.current=null;tell('This change could not be applied. Your drafts are still available.');return false;}
  if(!receiptCurrent(answer.receipt)){expectedOwn.current=null;tell('The input changed again while applying this change. Inspect the current dataset before continuing.');return false;}
  if(prepared.key===pendingField.key){candidateRef.current=null;setCandidate(null);}
  else if(candidateRef.current?.identity===prepared.record.identity){const next={...candidateRef.current,input:text,receipt:answer.receipt};candidateRef.current=next;setCandidate(next);}
  fieldChanges.current.delete(prepared.key);reviewRef.current=null;newRef.current=null;setCandidateReview(null);setNewCandidate(null);
  setCandidateMessage(null);
  return true;
 };
 const [pages,setPages]=useState(null),[failure,setFailure]=useState(null);
 const editable=typeof onChange==='function';
 const fields=useOwnedPreparationFields({input,owner,sourceContext,readOnly:readOnly||!editable,onChange:deliverPrepared,registerPreparationGuard,onDraftStateChange,readFields:readCompleteFields,patchField:patchPrepared});
 const snapshot=fields.model.presentation;
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 useInsertionEffect(()=>{committedScope.current=scope;return()=>{if(committedScope.current===scope){committedScope.current=null;candidateRef.current=null;candidateArrivalRef.current=null;reviewRef.current=null;newRef.current=null;if(expectedOwn.current?.scope===scope)expectedOwn.current=null;fieldChanges.current=new Map();composing.current=new Set();}};},[scope]);
 useInsertionEffect(()=>{if(expectedOwn.current?.scope===scope&&expectedOwn.current.text===input)return;if(candidateRef.current?.input!==input){candidateRef.current=null;reviewRef.current=null;newRef.current=null;fieldChanges.current=new Map();composing.current=new Set();}},[token]);
 useInsertionEffect(()=>{const captured={token,onExport};delegate.current=captured;return()=>{if(delegate.current===captured)delegate.current=null;};},[token,onExport]);
 const available=workspaceFieldStore.actorAvailable(sourceContext?.actorId);
 const current=()=>committed.current===token&&workspaceFieldStore.actorVersion()===epoch&&workspaceFieldStore.actorAvailable(sourceContext?.actorId)&&JSON.stringify(sourceContext??null)===sourceKey;
 const candidateFocusRef=useOwnedFieldFocus({request:candidateArrival,owner:candidateArrival?.record.identity??scope,enabled:available,isCurrent:()=>current()&&candidateArrivalRef.current===candidateArrival&&candidateRef.current===candidateArrival?.record});
 // One literal arrival gets one committed attempt, including hidden/no-node
 // attempts. It cannot wake up later when another task reveals the panel.
 useLayoutEffect(()=>{if(candidateArrivalRef.current===candidateArrival)candidateArrivalRef.current=null;});
 const rowCurrent=record=>current()&&candidateRef.current===record&&writable(record);
 const editCandidate=(record,field,value)=>{if(!rowCurrent(record)||reviewRef.current||field.advancedOnly&&!['enum','boolean'].includes(field.type))return;fieldChanges.current.set(field.key,{generation:++serial.current,value});fields.change(['enum','boolean'].includes(field.type)?{...field,advancedOnly:false}:field,value);};
 async function commitCandidate(record,field,review=null){
  if(!writable(record)){
   if(current()&&candidateRef.current===record&&!workspaceFieldStore.receiptCurrent(record.receipt))tell('The input or editing permissions changed. Revert this row’s unapplied drafts before changing other fields.');
   return;
  }
  if(composing.current.has(field.key))return;
  if(review?reviewRef.current!==review:candidateRef.current!==record)return;
  if(field.key!==pendingField.key&&!fieldChanges.current.has(field.key))return;
  const generation=fieldChanges.current.get(field.key)?.generation;
  try{let notification=onCandidateInputIntent?.(record.receipt);if(notification&&typeof notification.then==='function')notification=await notification;if(notification===false){tell('Preparation was not accepted. The dataset draft is retained.');return;}}catch{tell('Preparation notification failed. The unapplied dataset draft is retained.');return;}
  if(!writable(record)||fieldChanges.current.get(field.key)?.generation!==generation)return;
  if(review?reviewRef.current!==review:candidateRef.current!==record)return;
  writePermit.current={record,field:field.key,review};
  try{fields.commit(field);}finally{writePermit.current=null;}
 }
 const keyCandidate=(event,record,field)=>{
  if(!current()||candidateRef.current!==record)return;
  if(event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||composing.current.has(field.key)||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target!==event.currentTarget)return;
  if(event.key!=='Enter'){fields.keyDown(event,field);if(event.key==='Escape')fieldChanges.current.delete(field.key);return;}
  if(datasets[kindFor(record)].identifiers.includes(field.name)){event.preventDefault();return renameCandidate(record,field);}
  event.preventDefault();return commitCandidate(record,field);
 };
 const chooseCandidate=(index,opener,kind='candidate')=>{
  if(!current())return;if(!readOnly&&editable&&!fields.isReady()){tell('Finish or revert the current raw preparation drafts before switching datasets.');return;}
  const receipt=readInputReceipt?.(input)??null,record={scope,input,index,kind,identity:{},serial:++serial.current,receipt};candidateRef.current=record;fieldChanges.current=new Map();composing.current=new Set();setCandidate(record);setCandidateMessage(null);
  const document=opener?.ownerDocument,originalFocus=document?.activeElement;
  const request={token:{},record,isCurrent:()=>candidateArrivalRef.current===request&&current()&&candidateRef.current===record&&(!receipt||workspaceFieldStore.receiptCurrent(receipt))&&(!document||document.activeElement===originalFocus)};
  candidateArrivalRef.current=request;setCandidateArrival(request);
 };
 const closeCandidate=record=>{if(!current()||candidateRef.current!==record)return;if(!readOnly&&editable&&!fields.isReady()){tell(`Finish or revert ${kindFor(record)} drafts before closing.`);return;}candidateRef.current=null;setCandidate(null);};
 const beginReview=(record,field,result)=>{
  if(!writable(record))return;if(!result.ok){tell(result.error);return;}
  const review={scope,input,identity:{},record,receipt:record.receipt,field,result};reviewRef.current=review;setCandidateReview(review);
  if(field.key===pendingField.key)fields.change(field,'review');
 };
 const renameCandidate=(record,field)=>{
  if(!rowCurrent(record)||reviewRef.current||composing.current.has(field.key)||!fields.canCommitAlone(field))return;
  const draft=fieldChanges.current.get(field.key)?.value;if(draft===undefined)return;
  const result=datasets[kindFor(record)].identity(input,record.index,field.name,draft);
  if(result.ok&&result.text===input){fields.revert(field);fieldChanges.current.delete(field.key);return;}
  beginReview(record,field,result);
 };
 const deleteCandidate=record=>{if(!rowCurrent(record))return;if(!fields.isReady()){tell('Finish or revert raw preparation drafts before reviewing deletion.');return;}beginReview(record,pendingField,datasets[kindFor(record)].remove(input,record.index));};
 const confirmReview=async review=>{
  if(reviewRef.current!==review||review.confirming||!writable(review.record)||review.input!==input)return;
  const next={...review,confirming:true};reviewRef.current=next;setCandidateReview(next);
  try{await commitCandidate(next.record,next.field,next);}
  finally{if(current()&&reviewRef.current===next){const retained={...next,confirming:false};reviewRef.current=retained;setCandidateReview(retained);}}
 };
 const cancelReview=review=>{if(!current()||reviewRef.current!==review)return;fields.revert(review.field);reviewRef.current=null;setCandidateReview(null);newRef.current=null;setNewCandidate(null);};
 const beginAdd=(kind='candidate')=>{
  if(typeof kind!=='string'||!Object.hasOwn(datasets,kind))kind='candidate';
  if(!current()||!fields.isReady()){tell(`Finish or revert current preparation drafts before adding a ${kind}.`);return;}
  const record={scope,input,kind,identity:{},receipt:readInputReceipt?.(input)??null};if(!writable(record)){tell('Dataset editing is unavailable for the current input. You can still inspect the data and edit the existing constraints.');return;}
  candidateRef.current=null;setCandidate(null);
  setCandidateMessage(null);
  const adapter=datasets[kind],definitions=adapter.fields,source=adapter.read(input);
  const requiredKeys=Object.freeze([...adapter.identifiers,...(kind==='expression'?['median_TPM',...(source.variabilityColumnPresent?['expression_variability']:[])]:[])]);
  const adding={record,values:Object.fromEntries(definitions.map(field=>[field.key,''])),identity:{},generation:0,providedKeys:[],requiredKeys,dependency:source.dependency||source.error};newRef.current=adding;setNewCandidate(adding);fields.change(pendingField,'new dataset row');
 };
 const editNew=(adding,key,value)=>{
  if(!current()||reviewRef.current||newRef.current?.identity!==adding.identity||!writable(adding.record))return;
  const field=datasets[kindFor(adding.record)].fields.find(field=>field.key===key);
  if(field?.type==='boolean'&&!['','true','false'].includes(value))return;
  const next={...newRef.current,values:{...newRef.current.values,[key]:value},generation:++serial.current,providedKeys:[...new Set([...newRef.current.providedKeys,key])]};newRef.current=next;setNewCandidate(next);
 };
 const prepareAdd=adding=>{
  if(newRef.current!==adding||!writable(adding.record))return;
  const adapter=datasets[kindFor(adding.record)];
  if(!adapter.identifiers.every(key=>adding.providedKeys.includes(key))){tell('Supply each identifier or deliberately choose an empty supplied identifier. No default record is created.');return;}
  if(composing.current.size){tell(`Finish native composition before reviewing the supplied ${kindFor(adding.record)}.`);return;}
  const row=Object.fromEntries(adapter.identifiers.map(key=>[key,adding.values[key]]));
  for(const field of adapter.fields){const value=adding.values[field.key];if(adapter.identifiers.includes(field.key)||value==='')continue;if(field.type==='number'){if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())){tell(`Finish ${field.label} or leave it omitted.`);return;}row[field.key]=Number(value);}else row[field.key]=field.type==='boolean'?value==='true':value;}
  beginReview(adding.record,pendingField,adapter.append(input,row));
 };
 const cancelAdd=adding=>{if(!current()||newRef.current?.identity!==adding.identity)return;fields.revert(pendingField);newRef.current=null;reviewRef.current=null;for(const key of composing.current)if(key.startsWith('$new:'))composing.current.delete(key);setNewCandidate(null);setCandidateReview(null);};
 const commonChange=(field,value)=>{if(!current()||readOnly)return;fieldChanges.current.set(field.key,{generation:++serial.current,value});fields.change(field,value);};
 const commonCommit=field=>candidateRef.current?commitCandidate(candidateRef.current,field):fields.commit(field);
 const commonKey=(event,field)=>candidateRef.current?keyCandidate(event,candidateRef.current,field):fields.keyDown(event,field);
 const restoreDraftInspection=record=>{
  if(!current()||candidateRef.current!==record)return;for(const field of [...(candidateModel.fields||[]),pendingField]){fields.revert(field);fields.compositionEnd(field);fieldChanges.current.delete(field.key);}candidateRef.current=null;reviewRef.current=null;setCandidate(null);setCandidateReview(null);composing.current=new Set();
 };
 const cancelNewKey=(event,adding)=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.target!==event.currentTarget||newRef.current?.identity!==adding.identity||!current())return;
  event.preventDefault();event.stopPropagation();cancelAdd(adding);
 };
 const move=(key,next)=>{if(current())setPages(previous=>current()?{owner:token,values:{...(previous?.owner===token?previous.values:{}),[key]:next}}:previous);};
 const exportOriginal=()=>{
  if(!current()||delegate.current?.token!==token)return;
  const failed=()=>{if(current())setFailure({owner:token,message:'Original input could not be exported. Retry export or copy Advanced JSON.'});};
  try{Promise.resolve(delegate.current.onExport?.(input)).catch(failed);}catch{failed();}
 };
 const renderModelField=field=>{
  const path=field.path||field.insertionPath,error=fields.errorFor(field),blocked=readOnly||candidateReview?.scope===scope||newCandidate?.record.scope===scope;
  const editableField=field.type==='enum'?{...field,advancedOnly:false}:field;
  return <label key={field.key}>{field.label} ({field.unit})
   {field.type==='enum'?<select data-tissue-field={field.key} data-tissue-path={path.join('.')} aria-label={field.label} value={field.advancedOnly?'__advanced__':fields.valueFor(field)} disabled={!fields.available||blocked}
    onChange={event=>{commonChange(editableField,event.target.value);commonCommit(editableField);}}>
    <option value="" disabled={field.provided}>Omitted — producer default only on Run</option>{field.advancedOnly&&<option value="__advanced__">Advanced original value retained</option>}{field.choices.map(value=><option key={value} value={value}>{value}</option>)}
   </select>:<input type="text" inputMode={field.type==='array'?undefined:'decimal'} data-tissue-field={field.key} data-tissue-path={path.join('.')} aria-label={field.label} value={fields.valueFor(field)} readOnly={blocked||field.advancedOnly} disabled={!fields.available}
    onChange={event=>commonChange(field,event.target.value)} onBlur={()=>commonCommit(field)} onKeyDown={event=>commonKey(event,field)} onCompositionStart={()=>{if(current()&&!readOnly){composing.current.add(field.key);fields.compositionStart(field);}}} onCompositionEnd={()=>{if(current()&&!readOnly){composing.current.delete(field.key);fields.compositionEnd(field);}}}/>}
   <small>Changes {path.join('.')}{field.shadowedPaths.length>0?`; overriding ${field.shadowedPaths.map(path=>path.join('.')).join(', ')} stays unchanged`:''}. {field.hint}{field.advancedOnly?' Original representation remains in Advanced JSON.':''}</small>
   {error&&<span role="alert">{error}</span>}
  </label>;
 };
 return <section aria-label="Tissue preparation preview" style={{minWidth:0,maxWidth:'100%'}}>
  <h4>Tissue &amp; depth preparation</h4>
  {!available?<p role="status">Verified account unavailable. Original input inspection is paused.</p>:snapshot.status!=='ready'?<p role="status">Preview unavailable: {snapshot.error} Original Advanced JSON is unchanged.</p>:<>
   <p>Supplied scenario assumptions, not an inference about the opened DNA. Config overrides patient fields. Preparation changes do not run the model; existing model validation runs on explicit Run.</p>
   {editable&&<fieldset aria-label="Tissue numeric preparation"><legend>Prepare explicit tissue constraints</legend>{fields.model.fields.slice(0,4).map(renderModelField)}{renderModelField(fields.model.method)}<details><summary>More model assumptions</summary>{fields.model.fields.slice(4).map(renderModelField)}<p>MILP uses a conservative approximation and its coverage grid. Other methods retain their original model semantics. Seed representations outside ordinary nonnegative integers remain in Advanced JSON.</p></details>{fields.dirty&&<p role="status">Finish and commit numeric drafts with Enter or by leaving the field, or press Escape to revert. A new Run waits for committed input.</p>}</fieldset>}
   <dl>{snapshot.effectiveFields.map(field=><React.Fragment key={field.key}><dt>{labels[field.key]}</dt><dd>{field.provided?cell(field.value):'Omitted; producer default not materialized'}{field.path&&<> · {field.path.join('.')}</>}{field.shadowedPaths.length>0&&<> · overrides {field.shadowedPaths.map(path=>path.join('.')).join(', ')}</>}</dd></React.Fragment>)}</dl>
   {sections.map(section=>{
    const data=snapshot.datasets[section.key],lastPage=Math.max(0,Math.ceil((data.count??0)/50)-1),page=pages?.owner===token?Math.min(lastPage,pages.values[section.key]??0):0;
    const rows=data.rows?.slice(page*50,page*50+50)||[];
    return <section key={section.key} aria-label={`Tissue ${section.key} rows`}>
     <h5>{section.label}</h5><p>{data.sourceLabel}{data.path&&<> · {data.path.join('.')}</>}</p>
     {data.status==='omitted'?<p>Not supplied. No default records have been created by this preview.</p>:data.status==='unavailable'?<p role="status">Supplied value is not an array. Original JSON remains available for review.</p>:<>
      <p>{data.count} supplied rows · {data.count?page*50+1:0}–{Math.min(data.count,(page+1)*50)} shown. Original order; no all-row validation claimed.</p>
      <div data-tissue-table-scroll={section.key} role="region" aria-label={`${section.label} table scroll area`} tabIndex={0} style={{minWidth:0,maxWidth:'100%',overflowX:'auto'}}><table><thead><tr><th>Original row</th>{section.columns.map(key=><th key={key}>{key}</th>)}<th>Preparation</th></tr></thead><tbody>{rows.map((row,index)=><tr key={page*50+index} data-tissue-row={`${section.key}:${page*50+index}`}><td>{page*50+index+1}</td>{section.columns.map(key=><td key={key}>{row&&typeof row==='object'&&!Array.isArray(row)?cell(row[key]):'Unavailable row shape'}</td>)}{<td><button type="button" aria-label={`Inspect ${section.key==='tissues'?'tissue':section.key==='expression'?'expression':'candidate'} row ${page*50+index+1}`} onClick={event=>chooseCandidate(page*50+index,event?.currentTarget,section.key==='tissues'?'tissue':section.key==='expression'?'expression':'candidate')}>Inspect / prepare</button></td>}</tr>)}</tbody></table></div>
      <button type="button" aria-label={`Previous ${section.key} page`} disabled={page===0} onClick={()=>move(section.key,Math.max(0,page-1))}>Previous rows</button>
      <button type="button" aria-label={`Next ${section.key} page`} disabled={page>=lastPage} onClick={()=>move(section.key,Math.min(lastPage,page+1))}>Next rows</button>
     </>}
    </section>;
   })}
   <section aria-label="Candidate dataset preparation">
    <h5>Prepare supplied {datasetTitle[newRef.current?.identity===newCandidate?.identity&&newCandidate?newKind:selectedKind]}</h5><p>{newRef.current?.identity===newCandidate?.identity&&newCandidate?newCandidate.dependency:candidateModel.dependency||candidateModel.error}</p>
    <button type="button" disabled={readOnly||typeof writeCandidateInput!=='function'} onClick={beginAdd}>Add supplied candidate</button>
    <button type="button" disabled={readOnly||typeof writeCandidateInput!=='function'} onClick={()=>beginAdd('tissue')}>Add supplied tissue</button>
    <button type="button" disabled={readOnly||typeof writeCandidateInput!=='function'} onClick={()=>beginAdd('expression')}>Add supplied expression</button>
    {candidate?.scope===scope&&selection!==null&&candidateRef.current===candidate&&<fieldset key={candidate.serial} aria-label={`Original ${selectedKind} editor`}>
     <legend>Original {selectedKind} row {candidate.index+1} · {candidateModel.path?.join('.')}</legend>
     {!writable(candidate)&&<p role="status">The input or editing permissions changed. You can inspect this {selectedKind}; inspect the current row again before editing.</p>}
     {(candidateModel.fields||[]).map(field=><label key={field.key}>{field.label}
      {(field.type==='enum'||field.type==='boolean')&&writable(candidate)?<select {...{[datasets[selectedKind].attribute]:field.name}} value={field.advancedOnly?'__advanced__':fields.valueFor(field)} disabled={!!candidateReview} onChange={event=>{if(field.type==='boolean'&&!['true','false'].includes(event.target.value))return;editCandidate(candidate,field,field.type==='boolean'?event.target.value==='true':event.target.value);commitCandidate(candidate,field);}}>
       <option value="" disabled={field.provided}>Omitted — producer default {field.defaultHint}</option>{field.advancedOnly&&<option value="__advanced__">Advanced original value retained</option>}{(field.choices||['true','false']).map(value=><option key={value} value={value}>{value}</option>)}
      </select>:<input ref={field.name==='gene'||field.name==='name'?candidateFocusRef:undefined} type="text" inputMode={field.type==='number'?'decimal':undefined} {...{[datasets[selectedKind].attribute]:field.name}} value={fields.valueFor(field)} readOnly={!writable(candidate)||field.advancedOnly||!!candidateReview} onChange={event=>editCandidate(candidate,field,event.target.value)} onBlur={()=>datasets[selectedKind].identifiers.includes(field.name)?renameCandidate(candidate,field):commitCandidate(candidate,field)} onKeyDown={event=>keyCandidate(event,candidate,field)} onCompositionStart={()=>{if(rowCurrent(candidate)&&!reviewRef.current){composing.current.add(field.key);fields.compositionStart(field);}}} onCompositionEnd={()=>{if(rowCurrent(candidate)&&!reviewRef.current){composing.current.delete(field.key);fields.compositionEnd(field);}}}/>}
      <small>{field.advancedOnly?'Advanced representation preserved in original JSON.':field.defaultHint?`Omitted producer default: ${field.defaultHint}. No value is materialized.`:'Supplied identifier; no inferred gene mapping.'}</small>{fields.errorFor(field)&&<span role="alert">{fields.errorFor(field)}</span>}
     </label>)}
     <button type="button" aria-label={`Review ${selectedKind} deletion`} disabled={!writable(candidate)} onClick={()=>deleteCandidate(candidate)}>Review {selectedKind} deletion</button>
     <button type="button" aria-label={`Close ${selectedKind}`} onClick={()=>closeCandidate(candidate)}>Close {selectedKind}</button>
     {!writable(candidate)&&fields.dirty&&<button type="button" aria-label={`Revert unapplied ${selectedKind} drafts`} onClick={()=>restoreDraftInspection(candidate)}>Revert unapplied {selectedKind} drafts</button>}
    </fieldset>}
    {newCandidate?.record.scope===scope&&newRef.current?.identity===newCandidate.identity&&<fieldset aria-label={`New supplied ${newKind}`}>
     <legend>Explicit new {newKind} · omitted fields stay omitted</legend>
     {datasets[newKind].fields.map(field=><label key={field.key}>{field.label}{newCandidate.requiredKeys.includes(field.key)?' (required)':' (optional)'}
      {field.type==='enum'||field.type==='boolean'?<select data-tissue-new-field={field.key} value={newCandidate.values[field.key]} disabled={!!candidateReview} onChange={event=>editNew(newCandidate,field.key,event.target.value)} onKeyDown={event=>cancelNewKey(event,newCandidate)}><option value="">Omitted</option>{(field.choices||['true','false']).map(value=><option key={value} value={value}>{value}</option>)}</select>:<input type="text" data-tissue-new-field={field.key} value={newCandidate.values[field.key]} readOnly={!!candidateReview} onChange={event=>editNew(newCandidate,field.key,event.target.value)} onKeyDown={event=>cancelNewKey(event,newCandidate)} onCompositionStart={()=>{if(current()&&!reviewRef.current&&writable(newCandidate.record)&&newRef.current?.identity===newCandidate.identity)composing.current.add('$new:'+field.key);}} onCompositionEnd={()=>{if(current()&&newRef.current?.identity===newCandidate.identity)composing.current.delete('$new:'+field.key);}}/>}
     </label>)}
     <button type="button" onClick={()=>editNew(newCandidate,datasets[newKind].identifiers[0],'')}>Use empty supplied identifier</button>
     {newKind==='expression'&&<button type="button" onClick={()=>editNew(newCandidate,'tissue','')}>Use empty supplied tissue name</button>}
     <button type="button" aria-label={`Review supplied ${newKind}`} disabled={!!candidateReview} onClick={()=>prepareAdd(newCandidate)}>Review supplied {newKind}</button>
     <button type="button" aria-label={`Cancel new ${newKind} and revert draft`} onClick={()=>cancelAdd(newCandidate)}>Cancel new {newKind} and revert draft</button>
    </fieldset>}
    {candidateReview?.scope===scope&&reviewRef.current===candidateReview&&<fieldset aria-label={`${reviewTitle[reviewKind]} change review`} aria-busy={candidateReview.confirming===true}><legend>Review {reviewKind} change</legend><p>{candidateReview.result.review.message}</p>
     {!writable(candidateReview.record)&&<p role="status">This review no longer matches the current input or editing permissions. Your proposed change is kept for inspection. Cancel this review and inspect the current dataset again.</p>}
     <button type="button" aria-label={`Confirm ${reviewKind} change`} disabled={candidateReview.confirming||!writable(candidateReview.record)} onClick={()=>confirmReview(candidateReview)}>Confirm {reviewKind} change</button>
     <button type="button" aria-label={`Cancel change and revert ${reviewKind} draft`} onClick={()=>cancelReview(candidateReview)}>Cancel change and revert {reviewKind} draft</button>
    </fieldset>}
    {candidateMessage?.scope===scope&&<p role="status">{candidateMessage.message}</p>}
   </section>
   {snapshot.limitations.map(text=><p key={text}>{text}</p>)}
  </>}
  {available&&<button type="button" disabled={!onExport} onClick={exportOriginal}>Export original tissue input</button>}
  {failure?.owner===token&&<p role="status">{failure.message}</p>}
 </section>;
}
