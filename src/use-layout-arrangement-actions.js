import {useInsertionEffect,useMemo,useRef,useState} from 'react';

/** Admission for local arrangement controls; persistence remains in the original writer. */
export function useLayoutArrangementActions({layout,owner,opening,isCurrent,onChange,presentation}){
 const scoped=owner!==undefined||opening!==undefined||isCurrent!==undefined;
 const scope=useMemo(()=>({}),[layout,owner,opening,scoped]),committed=useRef(null),intent=useRef(null),admitting=useRef(false);
 const [choice,setChoice]=useState(null),ticket=choice?.scope===scope?choice:scope;
 useInsertionEffect(()=>{const entry={scope,ticket,owner,opening,isCurrent,onChange,presentation};committed.current=entry;if(intent.current?.scope!==scope)intent.current={scope,ticket};return()=>{if(committed.current===entry)committed.current=null;};});
 function current(){
  try{
   const entry=committed.current,same=()=>entry&&committed.current===entry&&entry.scope===scope&&entry.ticket===ticket&&intent.current?.ticket===ticket;
   if(!same()||typeof entry.onChange!=='function')return null;
   if(!scoped)return entry;
   if(!owner||!opening||typeof entry.isCurrent!=='function')return null;
   return entry.isCurrent(owner,opening)===true&&same()&&entry.isCurrent(owner,opening)===true&&same()?entry:null;
  }catch{return null;}
 }
 function update(build){
  if(admitting.current)return false;admitting.current=true;
  try{
   const entry=current();if(!entry)return false;
   const patch=build(entry.presentation);if(!patch||current()!==entry)return false;
   if(scoped)entry.onChange(old=>{if(current()!==entry)return null;const next=build(old);return current()===entry?next:null;});
   else entry.onChange(patch);
   if(current()===entry){const next={scope};next.ticket=next;intent.current=next;setChoice(next);}
   return true;
  }finally{admitting.current=false;}
 }
 return {update};
}
