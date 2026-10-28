import React,{useId,useMemo,useRef,useInsertionEffect} from 'react';
import {SettingsControl} from './settings-destination-context.js';
import {useOwnedNumericDraft} from './use-owned-numeric-draft.js';
import {motifParameters} from '../shared/automatic-analysis.js';
const bases=['A','C','G','T'];
export default function MotifBackgroundFields({value,draftOwner,context,isCurrent,onCommit}){
 const fallback=useMemo(()=>({}),[]),owner=draftOwner??fallback,id=useId(),committed=useRef(null),consumed=useRef(null);
 const options=base=>({value:value?.[base]??'',owner,context,min:0,max:1,label:'Motif background '+base,onCommit(){}});
 const drafts={A:useOwnedNumericDraft(options('A')),C:useOwnedNumericDraft(options('C')),G:useOwnedNumericDraft(options('G')),T:useOwnedNumericDraft(options('T'))};
 const token=useMemo(()=>({}),[owner,context,value,...bases.map(base=>drafts[base].raw)]);
 useInsertionEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 const current=()=>{try{return committed.current===token&&(!isCurrent||isCurrent()===true);}catch{return false;}};
 const validate=background=>{try{motifParameters({background,profileThreshold:''},{motifs:[]});return null;}catch(error){return error.message;}};
 const parsed=Object.fromEntries(bases.map(base=>[base,Number(drafts[base].raw)])),fieldError=bases.find(base=>!drafts[base].valid),error=fieldError?drafts[fieldError].error:validate(parsed),dirty=bases.some(base=>drafts[base].dirty),sum=fieldError?null:bases.reduce((total,base)=>total+parsed[base],0);
 function apply(){if(!current()||consumed.current===token)return;const reads=bases.map(base=>drafts[base].readPrepared());if(reads.some(value=>!value)||!reads.some(value=>value.dirty))return;const next={...value,...Object.fromEntries(bases.map((base,index)=>[base,reads[index].value]))};if(validate(next)||!current())return;consumed.current=token;onCommit(next);}
 function reset(){if(!current())return;for(const base of bases)drafts[base].reset();}
 function key(event){if(!current()||event.defaultPrevented||event.target!==event.currentTarget||event.isComposing||event.keyCode===229||event.nativeEvent?.isComposing||event.nativeEvent?.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;if(event.key==='Enter'){event.preventDefault();apply();}else if(event.key==='Escape'){event.preventDefault();reset();}}
 return <fieldset><legend>Fixed motif background probabilities (sum = 1)</legend>{bases.map(base=><label key={base}>{base}<SettingsControl id={'settings.motifs.background.'+base.toLowerCase()}><input aria-label={'Motif background '+base} type="text" inputMode="decimal" value={drafts[base].raw} aria-invalid={!!error||undefined} aria-describedby={id} onChange={event=>{if(current())drafts[base].onChange(event);}} onKeyDown={key}/></SettingsControl></label>)}<p id={id} role={error?'status':undefined}>{error||'Each probability is greater than 0 and less than 1; sum must be 1 (tolerance 0.000001).'}{sum!==null&&<> Draft sum: {sum}.</>} {dirty?'Pending group edits. Scoring uses the committed background until Apply or valid Enter. Escape restores all four probabilities.':'Scoring uses the committed background.'}</p><button type="button" disabled={!dirty||!!error} onClick={apply}>Apply background probabilities</button><button type="button" disabled={!dirty} onClick={reset}>Restore committed background</button></fieldset>;
}
