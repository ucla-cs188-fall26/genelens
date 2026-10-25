import {useMemo,useRef,useState,useInsertionEffect} from 'react';
import {historyFilterPresentation,filterHistoryRows,validHistoryActionFilter} from '../shared/history-filter-presentation.js';

const empty={rows:[],actors:[]};
export function useHistoryFilters({owner,opening,readCurrent,legacyOwner,open,events}){
 const scoped=owner!==undefined||opening!==undefined||readCurrent!==undefined,targetOwner=scoped?owner:legacyOwner;
 const lifetime=useMemo(()=>({owner:targetOwner}),[targetOwner]),scope=useMemo(()=>({lifetime,open,opening}),[lifetime,open,opening]);
 const defaults=useMemo(()=>({lifetime,family:'all',actor:'all'}),[lifetime]),[stored,setStored]=useState(defaults),choice=stored.lifetime===lifetime?stored:defaults;
 const committed=useRef(null),intent=useRef(null),admitting=useRef(false);
 const presentation=useMemo(()=>open?historyFilterPresentation(events):empty,[open,events]);
 const visible=useMemo(()=>open?filterHistoryRows(presentation.rows,choice).slice().reverse():[],[open,presentation,choice]);
 useInsertionEffect(()=>{const entry={lifetime,scope,owner:targetOwner,opening,open,scoped,readCurrent,choice,presentation};committed.current=entry;if(intent.current?.lifetime!==lifetime)intent.current=choice;return()=>{if(committed.current===entry)committed.current=null;};});
 useInsertionEffect(()=>()=>{committed.current=null;intent.current=null;},[]);
 const current=()=>{
  try{const entry=committed.current,same=()=>entry&&committed.current===entry&&entry.lifetime===lifetime&&entry.scope===scope&&entry.open&&entry.choice===choice&&intent.current===choice;
   if(!same())return null;if(!entry.scoped)return entry;
   return entry.owner&&entry.opening&&typeof entry.readCurrent==='function'&&entry.readCurrent(entry.owner,entry.opening)===true&&same()&&entry.readCurrent(entry.owner,entry.opening)===true&&same()?entry:null;
  }catch{return null;}
 };
 function change(field,value){
  if(admitting.current)return false;admitting.current=true;
  try{const entry=current();if(!entry)return false;
   if(field==='family'&&!validHistoryActionFilter(value)||field==='actor'&&value!=='all'&&value!=='unavailable'&&!entry.presentation.actors.some(actor=>actor.key===value)&&value!==entry.choice.actor)return false;
   const next=field==='clear'?{lifetime,family:'all',actor:'all'}:{...entry.choice,[field]:value};
   if(next.family===entry.choice.family&&next.actor===entry.choice.actor)return true;
   if(current()!==entry)return false;intent.current=next;setStored(next);return true;
  }finally{admitting.current=false;}
 }
 const reason=!open?'Open History to use these filters.':scoped&&(!owner||!opening||typeof readCurrent!=='function')?'History filters are not ready for this account and document. Reopen History.':null;
 return {choice,presentation,visible,reason,ready:open&&!reason,changeFamily:event=>change('family',event.target.value),changeActor:event=>change('actor',event.target.value),clear:()=>change('clear'),isCurrent:()=>!!current()};
}
