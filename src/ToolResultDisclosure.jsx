import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';

/** Presentation only: retain native details behavior without serializing closed output. */
export default function ToolResultDisclosure({value,initialOpen=false,owner,children}){
 const [open,setOpen]=useState(initialOpen),committed=useRef(null);
 const token=useMemo(()=>({}),[owner,value]);
 useLayoutEffect(()=>{committed.current=token;return()=>{if(committed.current===token)committed.current=null;};},[token]);
 const raw=useMemo(()=>open?JSON.stringify(value,null,2):null,[open,value]);
 return <details open={open} onToggle={event=>{if(event.target!==event.currentTarget||committed.current!==token)return;setOpen(event.currentTarget.open===true);}}>{children}{open&&<pre>{raw}</pre>}</details>;
}
