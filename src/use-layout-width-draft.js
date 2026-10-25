import {useMemo,useRef,useState,useInsertionEffect} from 'react';

/** Private text only. The existing local-presentation writer owns persistence. */
export function useLayoutWidthDraft({layout,panel,value,min,max,owner,opening,isCurrent,onCommit,presentation}){
 const scoped=owner!==undefined||opening!==undefined||isCurrent!==undefined;
 const scope=useMemo(()=>({}),[layout,panel,value,min,max,owner,opening,scoped]);
 const initial=useMemo(()=>({scope,raw:value}),[scope]),[stored,setStored]=useState(null),choice=stored?.scope===scope?stored:initial;
 const committed=useRef(null),intent=useRef(null),admitting=useRef(false);
 const ready=!scoped||!!owner&&!!opening&&typeof isCurrent==='function';
 useInsertionEffect(()=>{const entry={scope,choice,owner,opening,isCurrent,onCommit,presentation,ready};committed.current=entry;if(intent.current?.scope!==scope)intent.current=choice;return()=>{if(committed.current===entry)committed.current=null;};});
 function current(){
  try{const entry=committed.current,same=()=>entry&&committed.current===entry&&entry.scope===scope&&entry.choice===choice&&intent.current===choice&&entry.ready;
   if(!same())return null;if(!scoped)return entry;
   return entry.isCurrent(entry.owner,entry.opening)===true&&same()&&entry.isCurrent(entry.owner,entry.opening)===true&&same()?entry:null;
  }catch{return null;}
 }
 function change(event){
  if(admitting.current)return;admitting.current=true;
  try{const entry=current();if(!entry)return;const raw=event.target.value;if(typeof raw!=='string'||current()!==entry)return;const next={scope,raw};intent.current=next;setStored(next);}finally{admitting.current=false;}
 }
 const raw=choice.raw,text=String(raw),parsed=text.trim()!==''?Number(text):NaN,valid=Number.isFinite(parsed)&&parsed>=min&&parsed<=max,dirty=text!==String(value);
 function finish(commit,entry){
   if(current()!==entry||commit&&!valid)return;
   if(commit&&dirty&&!Object.is(parsed,Number(value))){const key=panel==='inspector'?'properties':'tools';entry.onCommit({panelWidths:{...entry.presentation.panelWidths,[panel]:parsed},windowSizes:{...entry.presentation.windowSizes,[key]:{...entry.presentation.windowSizes?.[key],width:parsed}}});if(current()!==entry)return;}
   intent.current=initial;setStored(null);
 }
 function keyDown(event){
  if(admitting.current||event.defaultPrevented||event.target!==event.currentTarget||event.isComposing||event.keyCode===229||event.nativeEvent?.isComposing||event.nativeEvent?.keyCode===229||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  admitting.current=true;
  try{const entry=current();if(!entry)return;event.preventDefault();finish(event.key==='Enter',entry);}finally{admitting.current=false;}
 }
 return {raw,dirty,valid,ready,onChange:change,onKeyDown:keyDown};
}
