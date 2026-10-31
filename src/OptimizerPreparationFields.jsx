import {editVariantLinkageMembership} from '../shared/variant-linkage-membership.js';
import {editRegulatoryTargetMembership} from '../shared/regulatory-target-membership.js';
import {patchVariantPanelGenotype} from '../shared/variant-panel-genotype.js';
import {useOptimizerPendingSection} from './optimizer-pending-edits.js';
import React,{useInsertionEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {readLosslessJSONObject} from '../shared/lossless-json-object.js';
import {useOwnedNumericKeys} from './use-owned-numeric-keys.js';
import {editHaplotypeReadMembership} from '../shared/haplotype-read-membership.js';
import {editAssemblyReadMembership} from '../shared/assembly-read-membership.js';
import {readOptimizerInputFields,patchOptimizerInputField} from '../shared/optimizer-input-fields.js';import {workspaceFieldStore} from './workspace-field-owner.js';
const pageSize=20;
export default function OptimizerPreparationFields({fragmentBuffer,input,kind,userId,owner,sourceContext,inputScope,readOnly=false,onChange,presentationReceipt,presentationContext,isPresentationCurrent}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion),{workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source);
 const lifetime=useMemo(()=>({}),[epoch,input,kind,userId,owner,sourceKey,workingSequence,inputScope?.owner,readOnly,presentationContext]),committed=useRef(null),delegate=useRef(null);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const value={owner:lifetime,onChange};delegate.current=value;return()=>{if(delegate.current===value)delegate.current=null;};},[lifetime,onChange]);
 const draftScope=useMemo(()=>({}),[epoch,kind,userId,owner,sourceKey,workingSequence,readOnly,presentationContext]);
 const model=useMemo(()=>readOptimizerInputFields(input,kind),[input,kind]),[localStored,setLocalStored]=useState(null),stored=fragmentBuffer?fragmentBuffer.read('OptimizerPreparationFields'):localStored,setStored=value=>{if(kind==='haplotype')weightIntent.current={};return fragmentBuffer?fragmentBuffer.write('OptimizerPreparationFields',value):setLocalStored(value);},carried=stored?.scope===draftScope&&presentationReceipt?.context===presentationContext&&presentationReceipt?.owner===owner&&presentationReceipt?.input===input&&presentationReceipt?.token===stored?.token,local=stored&&(fragmentBuffer||stored.owner===lifetime||carried)?stored:{owner:lifetime,drafts:{},indices:{},error:null};
 const targetEditOwner=useRef(null);
 useInsertionEffect(()=>{if(!['regulatory','variant-panel'].includes(kind))return;const value={local,lifetime};targetEditOwner.current=value;return()=>{if(targetEditOwner.current===value)targetEditOwner.current=null;};},[kind,local,lifetime]);
 function targetCurrent(){return current()&&targetEditOwner.current?.local===local&&targetEditOwner.current?.lifetime===lifetime&&(!fragmentBuffer||fragmentBuffer.read('OptimizerPreparationFields')===(stored??null));}
 const weightIntent=useRef({}),weightOwner=useRef(null),weightComposition=useRef(null),weightAck=useRef(null),weightStamp=weightIntent.current,weightScope=useMemo(()=>({}),[draftScope,inputScope?.owner]);
 useInsertionEffect(()=>{weightOwner.current={local,stamp:weightStamp};if(weightComposition.current!==weightScope)weightComposition.current=null;return()=>{if(weightOwner.current?.local===local)weightOwner.current=null;};},[local,weightStamp,weightScope]);
 function weightCurrent(){return kind==='haplotype'&&current()&&weightOwner.current?.local===local&&weightOwner.current.stamp===weightStamp&&weightIntent.current===weightStamp&&(!fragmentBuffer||fragmentBuffer.read('OptimizerPreparationFields')===(stored??null));}
 const weightKeys=useOwnedNumericKeys(weightCurrent,local);
 function prepareWeight(){
  if(!weightCurrent()||weightComposition.current===weightScope)return;
  try{const {model:data,entries}=readLosslessJSONObject(input),weightFields=entries.filter(entry=>entry.key==='weights');if(weightFields.length>1||entries.filter(entry=>entry.key==='reads').length>1)throw Error('Duplicate reads or weights fields are ambiguous; repair Advanced JSON first.');const weighted=weightFields.length&&data.weights!==null,raw=local.newHaplotypeWeight??'';
   if(weighted&&(!Array.isArray(data.weights)||!Array.isArray(data.reads)||data.weights.length!==data.reads.length||data.weights.some(value=>value!==null&&(typeof value!=='number'||!Number.isFinite(value)))))throw Error('This paired membership editor requires one finite numeric or explicit null weight per original read. Review or complete the original weights array in Advanced JSON; no associations are inferred.');
   if(weighted&&(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())||!Number.isFinite(Number(raw))))throw Error('Enter an explicit finite weight for the appended read.');
   if(!weighted&&raw.trim())throw Error('Unweighted input retains its omitted or null weights. Supply an explicit matching original weights array before adding a weighted read.');
   if(weightCurrent())setStored({...local,owner:lifetime,scope:draftScope,token:fragmentBuffer?.editToken||local.token||{},preparedHaplotypeWeight:raw,preparedHaplotypeWeightApplied:false,error:null});
  }catch(error){if(weightCurrent())setStored({...local,error:error.message});}
 }
 function restoreWeight(){if(weightCurrent())setStored({...local,owner:lifetime,scope:draftScope,token:fragmentBuffer?.editToken||local.token||{},newHaplotypeWeight:local.preparedHaplotypeWeight??'',error:null});}
 useLayoutEffect(()=>{const pending=weightAck.current;if(!pending)return;if(pending.scope!==draftScope||!current()||input!==pending.before&&input!==pending.text){weightAck.current=null;return;}if(input!==pending.text)return;weightAck.current=null;const form=fragmentBuffer?.read('OptimizerPreparationFields'),keys=Object.keys(pending.record).filter(key=>!['newHaplotypeRead','newHaplotypeWeight'].includes(key));if(fragmentBuffer?.currentEditToken?.()===pending.token&&form&&Object.keys(form).length===keys.length&&keys.every(key=>form[key]===pending.record[key]))setStored({...form,owner:lifetime,scope:draftScope,preparedHaplotypeWeight:pending.value,preparedHaplotypeWeightApplied:true,error:null});},[input,local,fragmentBuffer]);
 const available=typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 function current(){const {workingSequence:sequence,...now}=sourceContext??{};return committed.current===lifetime&&!readOnly&&available&&workspaceFieldStore.actorAvailable(userId)&&workspaceFieldStore.actorVersion()===epoch&&sequence===workingSequence&&JSON.stringify(now)===sourceKey&&typeof inputScope?.isCurrent==='function'&&inputScope.isCurrent()===true&&(presentationContext===undefined||isPresentationCurrent?.(presentationContext)===true)&&committed.current===lifetime;}
 const pendingRoot=useRef(null),pendingFields=Object.entries(local.drafts).filter(([token,raw])=>{try{const[key,index,field]=JSON.parse(token),group=model.collections.find(group=>group.key===key),row=group?.rows?.[index],value=index===null?model.fields.find(item=>item.key===key)?.value:field==='$value'?group?.dictionary?row?.value:row:field==='firstHaplotype'?row?.haplotypes?.[0]:field==='secondHaplotype'?row?.haplotypes?.[1]:field?.startsWith('genotype:')?row?.genotypes?.[model.samples?.[Number(field.slice(9))]]:row?.[field];return raw!==(['string','number','boolean'].includes(typeof value)?String(value):'');}catch{return false;}});
 const targetNodes=model.collections.find(group=>group.key==='nodes')?.rows,targetIndex=local.indices.regulatoryTargetNode,targetNode=Number.isSafeInteger(targetIndex)?targetNodes?.[targetIndex]:null,targetRows=model.collections.find(group=>group.key==='target')?.rows;
 const targetEntry=targetNode&&typeof targetNode.id==='string'?targetRows?.find(row=>row.id===targetNode.id):null,targetAlreadyPresent=!!targetEntry,targetChoicePending=kind==='regulatory'&&!!local.newRegulatoryTargetState&&(!targetAlreadyPresent||targetEntry.value!==Number(local.newRegulatoryTargetState));
 const unfinishedTargetValues=pendingFields.some(([token])=>{try{return JSON.parse(token)[0]==='target';}catch{return false;}});
 useOptimizerPendingSection({order:40,count:pendingFields.length+Number(targetChoicePending)+(kind==='variant-panel'?Number(!!local.newLinkageFirst)+Number(!!local.newLinkageSecond):0)+[...(kind==='assembly'?['newAssemblyRead']:kind==='haplotype'?['newHaplotypeRead','newHaplotypeWeight']:[])].filter(key=>typeof local[key]==='string'&&local[key]!=='').length,current,rootRef:pendingRoot});
 function change(token,value){if(current())setStored({...local,owner:lifetime,scope:draftScope,token:fragmentBuffer?.editToken||local.token||{},drafts:{...local.drafts,[token]:value},error:null});}
 function update(key,field,index=null){
  if(!current())return;const token=JSON.stringify([key,index,field.key]);if(!Object.hasOwn(local.drafts,token))return;const raw=local.drafts[token],value=field.type==='boolean'?(raw==='true'?true:raw==='false'?false:raw):raw;
  const result=kind==='variant-panel'&&field.key.startsWith('genotype:')?patchVariantPanelGenotype(input,{markerIndex:index,sampleIndex:Number(field.key.slice(9)),value}):patchOptimizerInputField(input,kind,key,value,{index,field:field.key});if(!current())return;if(!result.ok){setStored({...local,error:result.error});return;}if(result.text!==input&&delegate.current?.owner===lifetime)delegate.current.onChange(result.text,current,{primerEditToken:fragmentBuffer?.editToken||local.token});else if(result.text===input){const drafts={...local.drafts};delete drafts[token];setStored({...local,drafts,error:null});}
 }
 function control(key,field,value,index=null,unavailable=false){
  const token=JSON.stringify([key,index,field.key]),raw=local.drafts[token]??(['string','number','boolean'].includes(typeof value)?String(value):'');
  function numericKey(event){
   if(unavailable||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||!['Enter','Escape'].includes(event.key)||!current()||!Object.hasOwn(local.drafts,token))return;
   event.preventDefault();event.stopPropagation();
   if(event.key==='Enter'){update(key,field,index);return;}
   const drafts={...local.drafts};delete drafts[token];setStored({...local,drafts,error:null});
  }
  return <label key={field.key}>{field.label}
   {['boolean','choice'].includes(field.type)?<select aria-label={field.label} data-optimizer-field={key+':'+field.key} value={raw} disabled={unavailable} onChange={event=>change(token,event.target.value)}><option value="" disabled>Omitted or supplied in Advanced JSON</option>{(field.type==='boolean'?['true','false']:field.options).map(option=><option key={option} value={option}>{option==='true'?field.trueLabel:option==='false'?field.falseLabel:option}</option>)}</select>:<input type="text" inputMode={field.type==='number'?'decimal':'text'} aria-label={field.label} data-optimizer-field={key+':'+field.key} value={raw} disabled={unavailable} onChange={event=>change(token,event.target.value)} onKeyDown={field.type==='number'?numericKey:undefined}/>}
   <small>{field.hint} Omitted values stay omitted until an explicit update.</small>
   <button type="button" disabled={unavailable||!Object.hasOwn(local.drafts,token)} onClick={()=>update(key,field,index)}>Update {field.label.toLowerCase()}</button>
  </label>;
 }
 function readMembership(){
  const phased=kind==='haplotype',readDraft=phased?'newHaplotypeRead':'newAssemblyRead';
  const rows=model.collections.find(group=>group.key==='reads')?.rows,index=local.indices.reads??0;
  const isReadToken=token=>{try{return ['reads',...(phased?['weights']:[])].includes(JSON.parse(token)[0]);}catch{return false;}};
  const unfinished=Object.entries(local.drafts).some(([token,raw])=>{if(!isReadToken(token))return false;const [key,row]=JSON.parse(token),original=model.collections.find(group=>group.key===key)?.rows;return raw!==String(original?.[row]??'');});
  function clearReads(){return Object.fromEntries(Object.entries(local.drafts).filter(([token])=>!isReadToken(token)));}
  function membership(operation){
   if(!current()||phased&&operation==='append'&&(!weightCurrent()||weightComposition.current===weightScope))return;if(operation==='remove'&&unfinished){setStored({...local,error:'Update or explicitly discard unfinished '+(phased?'read and weight':'read')+' edits before removing an occurrence. Other raw fields are retained.'});return;}
   const result=(phased?editHaplotypeReadMembership:editAssemblyReadMembership)(input,operation,{sequence:local[readDraft]??'',weight:local.newHaplotypeWeight??'',index});if(!current())return;if(!result.ok){setStored({...local,error:result.error});return;}
   if(operation==='remove')setStored({...local,drafts:clearReads(),indices:{...local.indices,reads:Math.min(index,rows.length-2),...(phased?{weights:Math.min(local.indices.weights??0,rows.length-2)}:{})},error:null});
   if(delegate.current?.owner===lifetime){const record=fragmentBuffer?.read('OptimizerPreparationFields'),editToken=fragmentBuffer?.editToken||local.token,resultPromise=delegate.current.onChange(result.text,current,{primerEditToken:editToken});if(operation==='append'){const finish=()=>{const accepted=fragmentBuffer?.clearCommitted?.('OptimizerPreparationFields',record,[readDraft,...(phased?['newHaplotypeWeight']:[])],result.text,editToken);if(phased&&accepted)weightAck.current={scope:draftScope,before:input,text:result.text,value:local.newHaplotypeWeight??'',record,token:editToken};};if(resultPromise&&typeof resultPromise.then==='function')resultPromise.then(finish,()=>{});else finish();}}
  }
  return <fieldset><legend>{phased?'Observed read and weight membership':'Assembly read membership'}</legend><p>{phased?'Append an explicit 0/1/- read at every declared locus or remove its exact original occurrence. A supplied weight array must have one finite numeric or explicit null weight per read; removal keeps the paired original weights aligned. Omitted/null weights remain omitted/null. Existing solver limit: 1000 observed reads.':'Append an explicit oriented IUPAC read or remove the selected original occurrence. Existing solver limits are 1 to 16 reads and 100,000 bases per read. No orientation or error correction is inferred.'} No membership update runs optimization or changes DNA.</p>
   <label>{phased?'New observed read':'New oriented read'}<input type="text" aria-label={phased?'New observed read':'New oriented read'} value={local[readDraft]??''} onChange={event=>{if(current())setStored({...local,owner:lifetime,scope:draftScope,token:fragmentBuffer?.editToken||local.token||{},[readDraft]:event.target.value,error:null});}}/></label>
   {phased&&<label>Weight for appended observed read<input type="text" inputMode="decimal" aria-label="Weight for appended observed read" value={local.newHaplotypeWeight??''} onChange={event=>{if(weightCurrent())setStored({...local,owner:lifetime,scope:draftScope,token:fragmentBuffer?.editToken||local.token||{},newHaplotypeWeight:event.target.value,error:null});}} onCompositionStart={()=>{if(weightCurrent())weightComposition.current=weightScope;}} onCompositionEnd={()=>{if(weightCurrent()&&weightComposition.current===weightScope)weightComposition.current=null;}} onKeyDown={event=>weightKeys(event,{enabled:weightComposition.current!==weightScope,hasDraft:Object.hasOwn(local,'newHaplotypeWeight'),onCommit:prepareWeight,onRestore:restoreWeight})}/><small>Enter an explicit finite coefficient when the original weight array is supplied. Leave empty for omitted/null weights; original mismatch coefficient default 1 stays implicit. Enter prepares only this local weight; Escape restores the last prepared value or an empty draft. Appending remains a separate paired action.</small>{Object.hasOwn(local,'preparedHaplotypeWeight')&&<span role={'status'}>{local.preparedHaplotypeWeightApplied?'Last acknowledged appended weight: ':'Weight prepared locally; not appended: '}{local.preparedHaplotypeWeight===''?'omitted':local.preparedHaplotypeWeight}</span>}</label>}
   <button type="button" onClick={()=>membership('append')}>{phased?'Append observed read and weight':'Append oriented read'}</button><button type="button" disabled={!rows?.length} onClick={()=>membership('remove')}>Remove selected read occurrence</button>
   {unfinished&&<><p>Unfinished {phased?'read and weight':'read'} edits are retained. Update or discard them explicitly before changing row positions.</p><button type="button" onClick={()=>{if(current())setStored({...local,drafts:clearReads(),error:null});}}>{phased?'Discard unfinished read and weight edits':'Discard unfinished read edits'}</button></>}
  </fieldset>;
 }
 function sampleGenotype(index,row){
  if(kind!=='variant-panel')return null;
  const samples=model.samples;
  if(!samples?.length)return <p>Supply explicit sample identities in Advanced JSON before editing genotype calls.</p>;
  const selected=Math.max(0,Math.min(local.indices.genotypeSample??0,samples.length-1)),sample=samples[selected],start=Math.floor(selected/pageSize)*pageSize,stop=Math.min(samples.length,start+pageSize);
  const validSample=typeof sample==='string'&&!!sample&&samples.filter(name=>name===sample).length===1;
  const field={key:'genotype:'+selected,type:'number',label:'Sample allele dosage',hint:'Explicit numeric 0, 1 or 2 for the selected sample and marker. Other supplied call encodings remain available in Advanced JSON. No call is inferred.'},token=JSON.stringify(['snps',index,field.key]),present=row?.genotypes!==null&&typeof row?.genotypes==='object'&&Object.hasOwn(row.genotypes,sample),value=present?row.genotypes[sample]:undefined;
  const original=['string','number','boolean'].includes(typeof value)?String(value):'',unfinished=Object.hasOwn(local.drafts,token)&&local.drafts[token]!==original;
  function select(next){if(current()&&Number.isSafeInteger(next)&&next>=0&&next<samples.length)setStored({...local,indices:{...local.indices,genotypeSample:next},error:null});}
  function missing(){
   if(!current()||unfinished)return;
   const result=patchVariantPanelGenotype(input,{markerIndex:index,sampleIndex:selected,remove:true});
   if(!current())return;if(!result.ok){setStored({...local,error:result.error});return;}
   if(result.text===input)return;
   const drafts={...local.drafts};delete drafts[token];setStored({...local,drafts,error:null});
   if(delegate.current?.owner===lifetime)delegate.current.onChange(result.text,current,{primerEditToken:fragmentBuffer?.editToken||local.token});
  }
  return <fieldset><legend>Sample genotype calls</legend>
   <label>Genotype sample<select aria-label="Genotype sample" value={String(selected)} onChange={event=>select(Number(event.target.value))}>{samples.slice(start,stop).map((name,offset)=><option key={start+offset} value={String(start+offset)}>{typeof name==='string'?name:'Unsupported sample identity'}</option>)}</select></label>
   <div className="inline-actions"><button type="button" disabled={start===0} onClick={()=>select(Math.max(0,start-pageSize))}>Previous genotype samples</button><button type="button" disabled={stop>=samples.length} onClick={()=>select(stop)}>Next genotype samples</button></div>
   <p>Marker {typeof row?.id==='string'?row.id:'without a declared identity'}; sample {typeof sample==='string'?sample:'unsupported identity'}. {present?'A call is explicitly supplied.':'Call is missing; it does not distinguish this sample from another.'}</p>
   {validSample?<>{control('snps',field,value,index)}
   <button type="button" disabled={!present||unfinished} onClick={missing}>Mark sample call missing</button></>:<p role="status">Choose a sample with one unique nonempty string identity. Other sample rows remain available; repair unsupported identities in Advanced JSON.</p>}
   <small>Missing removes only this call. Zero remains an explicit numeric call. Update or discard an unfinished dosage before marking it missing. Editing calls does not infer ancestry or submit optimization.</small>
  </fieldset>;
 }
 function changeTargetMembership(nodeIndex,remove=false){
  if(!targetCurrent()||unfinishedTargetValues)return;
  const result=editRegulatoryTargetMembership(input,{nodeIndex,value:local.newRegulatoryTargetState??'',remove});
  if(!targetCurrent())return;if(!result.ok){setStored({...local,error:result.error});return;}
  if(result.text===input)return;
  if(delegate.current?.owner===lifetime){
   const record=fragmentBuffer?.read('OptimizerPreparationFields'),editToken=fragmentBuffer?.editToken||local.token,published=delegate.current.onChange(result.text,current,{primerEditToken:editToken});
   const finish=()=>{if(nodeIndex===targetIndex)fragmentBuffer?.clearCommitted?.('OptimizerPreparationFields',record,['newRegulatoryTargetState'],result.text,editToken);};
   if(published&&typeof published.then==='function')published.then(finish,()=>{});else finish();
  }
 }
 function regulatoryTargetMembership(){
  if(kind!=='regulatory')return null;
  if(!Array.isArray(targetNodes)||!targetNodes.length)return <fieldset><legend>Final-state requirement membership</legend><p>Supply original nodes in Advanced JSON before choosing a final-state requirement. No network is inferred.</p></fieldset>;
  const selected=Number.isSafeInteger(targetIndex)&&targetIndex>=0&&targetIndex<targetNodes.length?targetIndex:null,start=selected===null?0:Math.floor(selected/pageSize)*pageSize,stop=Math.min(targetNodes.length,start+pageSize),node=selected===null?null:targetNodes[selected],valid=typeof node?.id==='string'&&!!node.id&&targetNodes.filter(value=>value?.id===node.id).length===1;
  function choose(next){if(targetCurrent()&&Number.isSafeInteger(next)&&next>=0&&next<targetNodes.length)setStored({...local,indices:{...local.indices,regulatoryTargetNode:next},error:null});}
  function discard(){if(!targetCurrent())return;const indices={...local.indices};delete indices.regulatoryTargetNode;setStored({...local,indices,newRegulatoryTargetState:'',error:null});}
  return <fieldset><legend>Final-state requirement membership</legend>
   <label>Final target node<select aria-label="Final target node" value={selected===null?'':String(selected)} onChange={event=>{if(event.target.value!=='')choose(Number(event.target.value));}}><option value="" disabled>Choose a supplied node</option>{targetNodes.slice(start,stop).map((value,offset)=><option key={start+offset} value={String(start+offset)}>{typeof value?.id==='string'?value.id:'Unsupported node identity'}</option>)}</select></label>
   <div className="inline-actions"><button type="button" disabled={start===0} onClick={()=>choose(Math.max(0,start-pageSize))}>Previous final target nodes</button><button type="button" disabled={stop>=targetNodes.length} onClick={()=>choose(stop)}>Next final target nodes</button></div>
   {selected!==null&&!valid&&<p role="status">Choose a node with one unique nonempty string identity. Other supplied nodes remain available; repair unsupported identities in Advanced JSON.</p>}
   <label>New required final state<select aria-label="New required final state" value={local.newRegulatoryTargetState??''} onChange={event=>{if(targetCurrent())setStored({...local,newRegulatoryTargetState:event.target.value,error:null});}}><option value="" disabled>Choose an explicit binary state</option><option value="0">0 (off)</option><option value="1">1 (on)</option></select></label>
   {targetAlreadyPresent&&<p>This node already has a final-state requirement. Use its existing value control, or remove the selected requirement explicitly.</p>}
   {unfinishedTargetValues&&<p>Update or discard unfinished final-state edits before changing requirement membership.</p>}
   <button type="button" disabled={!valid||targetAlreadyPresent||unfinishedTargetValues||!['0','1'].includes(local.newRegulatoryTargetState)} onClick={()=>changeTargetMembership(selected)}>Add final-state requirement</button>
   <button type="button" disabled={selected===null&&!local.newRegulatoryTargetState} onClick={discard}>Discard final target choice</button>
   <small>Adding a requirement constrains only this node at the final time step. No initial state, network or biology is inferred. Removing a requirement releases that constraint and retains the node and network. Editing does not run optimization or change DNA.</small>
  </fieldset>;
 }
 function linkageMembership(){
  if(kind!=='variant-panel')return null;
  const markers=model.collections.find(group=>group.key==='snps')?.rows;let pairs;
  try{pairs=readLosslessJSONObject(input).model.linkageConflicts;}catch{}
  const rows=Array.isArray(pairs)?pairs:[],validId=index=>typeof markers?.[index]?.id==='string'&&!!markers[index].id&&markers.filter(row=>row?.id===markers[index].id).length===1;
  function choose(key,value){if(targetCurrent())setStored({...local,[key]:value,error:null});}
  function edit(removeIndex){if(!targetCurrent())return;const result=editVariantLinkageMembership(input,{firstIndex:local.newLinkageFirst?Number(local.newLinkageFirst)-1:undefined,secondIndex:local.newLinkageSecond?Number(local.newLinkageSecond)-1:undefined,removeIndex});if(!targetCurrent())return;if(!result.ok){setStored({...local,error:result.error});return;}if(result.text===input)return;
   if(delegate.current?.owner===lifetime){const record=fragmentBuffer?.read('OptimizerPreparationFields'),editToken=fragmentBuffer?.editToken||local.token,published=delegate.current.onChange(result.text,current,{primerEditToken:editToken});const finish=()=>{if(removeIndex===undefined)fragmentBuffer?.clearCommitted?.('OptimizerPreparationFields',record,['newLinkageFirst','newLinkageSecond'],result.text,editToken);};if(published&&typeof published.then==='function')published.then(finish,()=>{});else finish();}
  }
  function picker(key,label){const selected=local[key]?Number(local[key])-1:null,usable=Number.isSafeInteger(selected)&&selected>=0&&selected<(markers?.length??0),start=usable?Math.floor(selected/pageSize)*pageSize:0,stop=Math.min(markers?.length??0,start+pageSize);return <fieldset><legend>{label}</legend><select aria-label={label} value={usable?String(selected+1):''} onChange={event=>choose(key,event.target.value)}><option value="" disabled>Choose a supplied marker</option>{markers?.slice(start,stop).map((row,i)=><option key={start+i} value={String(start+i+1)}>{typeof row?.id==='string'?row.id:'Unsupported marker identity'}</option>)}</select><div className="inline-actions"><button type="button" disabled={start===0} onClick={()=>choose(key,String(Math.max(0,start-pageSize)+1))}>Previous {label.toLowerCase()} page</button><button type="button" disabled={stop>=(markers?.length??0)} onClick={()=>choose(key,String(stop+1))}>Next {label.toLowerCase()} page</button></div>{usable&&!validId(selected)&&<p role="status">Choose one unique nonempty string marker identity, or repair Advanced JSON.</p>}</fieldset>;}
  const index=Math.max(0,Math.min(local.indices.linkageConflict??0,Math.max(0,rows.length-1))),start=Math.floor(index/pageSize)*pageSize,stop=Math.min(rows.length,start+pageSize),pair=rows[index];
  const label=pair=>Array.isArray(pair)&&pair.length===2&&pair.every(id=>typeof id==='string')?pair.join(' / '):'Unsupported original pair';
  return <fieldset><legend>Linkage conflict membership</legend><p>Explicitly forbid selecting two supplied markers together. No linkage is inferred; editing does not run optimization or change DNA.</p>{picker('newLinkageFirst','First linkage marker')}{picker('newLinkageSecond','Second linkage marker')}
   <button type="button" disabled={!local.newLinkageFirst||!local.newLinkageSecond||local.newLinkageFirst===local.newLinkageSecond||!validId(Number(local.newLinkageFirst)-1)||!validId(Number(local.newLinkageSecond)-1)} onClick={()=>edit()}>Add linkage conflict</button>
   <button type="button" disabled={!local.newLinkageFirst&&!local.newLinkageSecond} onClick={()=>{if(targetCurrent())setStored({...local,newLinkageFirst:'',newLinkageSecond:'',error:null});}}>Discard linkage choice</button>
   {rows.length?<><label>Original linkage conflict<select aria-label="Original linkage conflict" value={String(index)} onChange={event=>{if(targetCurrent())setStored({...local,indices:{...local.indices,linkageConflict:Number(event.target.value)},error:null});}}>{rows.slice(start,stop).map((row,i)=><option key={start+i} value={String(start+i)}>{start+i+1}: {label(row)}</option>)}</select></label><div className="inline-actions"><button type="button" disabled={start===0} onClick={()=>{if(targetCurrent())setStored({...local,indices:{...local.indices,linkageConflict:Math.max(0,start-pageSize)}});}}>Previous linkage conflicts</button><button type="button" disabled={stop>=rows.length} onClick={()=>{if(targetCurrent())setStored({...local,indices:{...local.indices,linkageConflict:stop}});}}>Next linkage conflicts</button></div><button type="button" onClick={()=>edit(index)}>Remove selected linkage conflict</button></>:<p>{pairs==null?'No linkage conflicts supplied.':Array.isArray(pairs)?'No linkage conflicts supplied.':'Repair the unsupported linkage container in Advanced JSON.'}</p>}
  </fieldset>;
 }
 function section(group){const index=local.indices[group.key]??0,rows=group.rows,start=Math.floor(index/pageSize)*pageSize,stop=rows?Math.min(rows.length,start+pageSize):0,row=rows?.[index];
  function select(next){if(current()&&rows&&Number.isSafeInteger(next)&&next>=0&&next<rows.length)setStored({...local,indices:{...local.indices,[group.key]:next},error:null});}
  return <fieldset key={group.key}><legend>{group.label}</legend>{!rows?<p>Supply the original {group.key} {group.dictionary?'object':'array'} in Advanced JSON; no data is inferred.</p>:!rows.length?<p>No {group.key} rows supplied.</p>:<>
   <p>{rows.length} original rows; rows {start+1}–{stop} shown. All rows remain available.</p><label>{group.label} row<select data-optimizer-collection={group.key} value={String(index)} onChange={event=>select(Number(event.target.value))}>{rows.slice(start,stop).map((value,offset)=><option key={start+offset} value={String(start+offset)}>Row {start+offset+1}{typeof value?.id==='string'?': '+value.id:''}</option>)}</select></label>
   <div className="inline-actions"><button type="button" disabled={start===0} onClick={()=>select(Math.max(0,start-pageSize))}>Previous {group.label.toLowerCase()} page</button><button type="button" disabled={stop>=rows.length} onClick={()=>select(stop)}>Next {group.label.toLowerCase()} page</button></div>
   {group.fields.map(field=>control(group.key,field,field.key==='$value'?group.dictionary?row?.value:row:field.key==='firstHaplotype'?row?.haplotypes?.[0]:field.key==='secondHaplotype'?row?.haplotypes?.[1]:row?.[field.key],index,kind==='metabolic'&&field.key==='objective'&&row?.id===model.fields.find(value=>value.key==='product')?.value))}{group.key==='snps'&&sampleGenotype(index,row)}{kind==='regulatory'&&group.key==='target'&&<button type="button" disabled={unfinishedTargetValues} onClick={()=>changeTargetMembership(targetNodes?.findIndex(node=>node?.id===row?.id)??-1,true)}>Remove selected final-state requirement</button>}
  </>}</fieldset>;
 }
 return <fieldset ref={pendingRoot} tabIndex={-1} className="optimizer-preparation-fields" disabled={readOnly||!available}><legend>Structured optimizer preparation</legend>
  <p>Update an explicit field or original row, then run separately. No update submits a solver job or changes DNA. Unknown input fields, original metadata and complete Advanced JSON exports are retained.</p>
  {!model.ok?<p role="alert">{model.error} Original input is unchanged.</p>:<>{model.fields.map(field=>control(field.key,field,field.value))}{model.collections.map(section)}{regulatoryTargetMembership()}{linkageMembership()}{['assembly','haplotype'].includes(kind)&&readMembership()}</>}
  {local.error&&<p role="alert">{local.error} No input was changed.</p>}
 </fieldset>;
}
