import React,{useState} from 'react';
import {ChevronDown} from 'lucide-react';

export const IMMERSIVE_GROUPS=Object.freeze([['menu','Menu'],['tools','Tools'],['view','View'],['location','Location'],['info','Info']]);

/** Local presentation only. Primary navigation starts visible in Immersive. */
export function useImmersiveGroups(){
 const [open,setOpen]=useState(()=>new Set(['menu','tools']));
 const toggle=id=>setOpen(previous=>{const next=new Set(previous);if(!next.delete(id))next.add(id);return next;});
 return {open,toggle,attribute:IMMERSIVE_GROUPS.filter(([id])=>open.has(id)).map(([id])=>id).join(' ')};
}

export default function ImmersiveToggles({open,onToggle}){
 return <nav className="immersive-toggles" aria-label="Show or hide workspace controls" data-genome-input-owner="immersive-toggles">
  {IMMERSIVE_GROUPS.map(([id,label])=><button key={id} type="button" aria-expanded={open.has(id)} onClick={()=>onToggle(id)}>{label}<ChevronDown size={13} aria-hidden="true"/></button>)}
 </nav>;
}
