import {createContext,useContext,useInsertionEffect,useLayoutEffect,useMemo,useRef,useSyncExternalStore} from 'react';
export const OptimizerPendingEditsContext=createContext(null);
/** Ephemeral presentation metadata only; original input scope owns currentness. */
export function useOptimizerPendingEdits(owner,isCurrent){
 const guard=useRef(null);useInsertionEffect(()=>{const value={owner,isCurrent};guard.current=value;return()=>{if(guard.current===value)guard.current=null;};},[owner,isCurrent]);
 const registry=useMemo(()=>{const records=new Map(),listeners=new Set();let version=0;const emit=()=>{version++;for(const listener of listeners)listener();};return {
  subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);},snapshot:()=>version,
  register(record){records.set(record,record);emit();return()=>{if(records.delete(record))emit();};},
  pending(){return guard.current?.owner===owner&&guard.current.isCurrent()===true?[...records.values()].filter(record=>record.count>0&&record.current()).sort((a,b)=>a.order-b.order):[];},
  returnToFirst(){const record=this.pending()[0];if(record&&guard.current?.owner===owner&&guard.current.isCurrent()===true&&record.current())record.focus();},
 };},[owner]);
 useSyncExternalStore(registry.subscribe,registry.snapshot,registry.snapshot);
 return {registry,count:registry.pending().reduce((sum,record)=>sum+record.count,0)};
}
export function useOptimizerPendingSection({count,current,rootRef,findTarget,order=0}){
 const registry=useContext(OptimizerPendingEditsContext),latest=useRef(null);
 useInsertionEffect(()=>{const value={registry,current,findTarget};latest.current=value;return()=>{if(latest.current===value)latest.current=null;};},[registry,current,findTarget]);
 useLayoutEffect(()=>{if(!registry||!Number.isSafeInteger(count)||count<=0)return;const record={count,order,current:()=>latest.current?.registry===registry&&latest.current.current()===true,focus(){if(!record.current())return;const root=rootRef.current;if(!root)return;for(let node=root;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;const target=latest.current?.findTarget?.(root)||root;if(!record.current())return;target.scrollIntoView?.({block:'center'});if(record.current())target.focus?.({preventScroll:true});}};return registry.register(record);},[registry,count,rootRef,order]);
}

/** Display comparison only, never validation, defaults or a Run permission. */
export function optimizerDraftMatches(raw,value){const display=['string','number','boolean'].includes(typeof value)?String(value):'';return raw===display||typeof value==='number'&&typeof raw==='string'&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())&&Object.is(Number(raw),value);}
export function optimizerPendingCount(values,original){let count=0;for(const [key,raw]of Object.entries(values??{})){try{if(!optimizerDraftMatches(raw,original(key)))count++;}catch{count++;}}return count;}
