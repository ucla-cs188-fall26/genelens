import {useInsertionEffect,useLayoutEffect,useMemo,useRef,useSyncExternalStore} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {acquireToolField,toolFieldScope} from '../shared/tool-field-scope.js';
// Presentation only. The original private per-tool field owns an opaque token;
// no input, DNA, defaults, job authority or serialized provenance is copied.
const fragments=new WeakMap();
export function useOptimizerFragmentBuffer({workspaceId,panelScope,kind,input,userId,epoch,sourceContext,enabled}){
 const {workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source);
 const entries=useMemo(()=>typeof userId==='string'&&!!userId&&store.actorAvailable(userId)?{buffer:store.acquire(workspaceId,toolFieldScope(panelScope,kind),'structuredFragments',null),input:acquireToolField(store,workspaceId,panelScope,kind,'input',input).entry,ownership:store.acquire(workspaceId,panelScope,'ownership:'+kind,{})}:null,[workspaceId,panelScope,kind,userId,epoch]);
 const token=useSyncExternalStore(fn=>entries?store.subscribe(entries.buffer,fn):()=>{},()=>entries?store.value(entries.buffer):null,()=>null);
 const capture=useMemo(()=>({}),[entries,sourceKey,workingSequence,enabled]),committed=useRef(null);
 useInsertionEffect(()=>{committed.current=capture;return()=>{if(committed.current===capture)committed.current=null;};},[capture]);
 function current(requireCommitted=true){const {workingSequence:now,...metadata}=sourceContext??{};return enabled&&(!requireCommitted||committed.current===capture)&&!!entries&&store.actorAvailable(userId)&&store.actorVersion()===epoch&&now===workingSequence&&JSON.stringify(metadata)===sourceKey;}
 function original(requireCommitted=false){const actual=entries&&store.value(entries.buffer),data=actual&&fragments.get(actual);return current(requireCommitted)&&data?.epoch===epoch&&data.sourceKey===sourceKey&&data.sequence===workingSequence?data:null;}
 function valid(){const data=original();return data&&store.receiptCurrent(data.inputReceipt)&&store.receiptCurrent(data.ownershipReceipt)&&store.value(entries.input)===input?data:null;}
 useLayoutEffect(()=>{if(!entries||!store.actorAvailable(userId)||store.actorVersion()!==epoch)return;const actual=store.value(entries.buffer),data=actual&&fragments.get(actual);if(actual&&(!data||data.epoch!==epoch||data.sourceKey!==sourceKey||data.sequence!==workingSequence||!store.receiptCurrent(data.inputReceipt)||!store.receiptCurrent(data.ownershipReceipt)))store.set(entries.buffer,null);},[entries,token,sourceKey,workingSequence,epoch,userId]);
 function read(name){return valid()?.forms[name]??null;}
 function write(name,value){if(!current()||store.value(entries.input)!==input)return;const previous=valid(),data={epoch,sourceKey,sequence:workingSequence,inputReceipt:store.receipt(entries.input),ownershipReceipt:store.receipt(entries.ownership),editToken:previous?.editToken??(value?.token&&typeof value.token==='object'?value.token:{}),forms:{...previous?.forms,[name]:value}},next={};fragments.set(next,data);store.set(entries.buffer,next);}
 // Called only inside binding's verified original writer publication bracket.
 function acknowledge(editToken){const data=original(true);if(!data||data.editToken!==editToken)return;const next={};fragments.set(next,{...data,inputReceipt:store.receipt(entries.input),ownershipReceipt:store.receipt(entries.ownership)});store.set(entries.buffer,next);}
 // Clear only an explicitly submitted append draft after the actual original
 // private writer ACK. A newer form record, actor/source or input receipt wins.
 function clearCommitted(name,record,keys,text,editToken){const data=original(true);if(!record||!data||data.editToken!==editToken||data.forms[name]!==record||!store.receiptCurrent(data.inputReceipt)||!store.receiptCurrent(data.ownershipReceipt)||store.value(entries.input)!==text)return false;const form={...record};for(const key of keys)delete form[key];const next={};fragments.set(next,{...data,forms:{...data.forms,[name]:form}});store.set(entries.buffer,next);return true;}
 // Guide scalar keys are cleared only after the same original writer ACK.
 // Sibling values and other forms remain under their exact existing receipts.
 function clearCommittedValues(name,record,keys,text,editToken){const data=original(true);if(name!=='GuidePreparationFields'||!record||!data||data.editToken!==editToken||data.forms[name]!==record||!store.receiptCurrent(data.inputReceipt)||!store.receiptCurrent(data.ownershipReceipt)||store.value(entries.input)!==text)return false;const values={...record.values};for(const key of keys)delete values[key];const clearError=Array.isArray(record.errorKeys)&&record.errorKeys.some(key=>keys.includes(key)),form={...record,values,...(clearError?{error:null,errorKeys:null}:{})},next={};fragments.set(next,{...data,forms:{...data.forms,[name]:form}});store.set(entries.buffer,next);return true;}
 return {read,write,acknowledge,clearCommitted,clearCommittedValues,currentEditToken:()=>valid()?.editToken,editToken:valid()?.editToken,token};
}
