import {useInsertionEffect,useMemo,useRef} from 'react';
import {workspaceFieldStore as store} from './workspace-field-owner.js';
import {acquireToolField} from '../shared/tool-field-scope.js';
/** Original input receipt only; this scope cannot submit a scientific run. */
export function useGuideInputScope({workspaceId,panelScope,kind,input,userId,enabled,owner,epoch}){
 const entry=useMemo(()=>['crispr','minimal-guides','multiplex-crispr','population-crispr'].includes(kind)&&typeof userId==='string'&&!!userId&&store.actorAvailable(userId)?acquireToolField(store,workspaceId,panelScope,kind,'input',input).entry:null,[workspaceId,panelScope,kind,userId,epoch]);
 const receipt=entry?store.receipt(entry):null;
 const capture=useMemo(()=>({owner,entry,receipt,input}),[owner,entry,receipt,input,enabled]);
 const committed=useRef(null);useInsertionEffect(()=>{committed.current=capture;return()=>{if(committed.current===capture)committed.current=null;};},[capture]);
 return useMemo(()=>({owner:capture,isCurrent:()=>enabled&&committed.current===capture&&typeof userId==='string'&&!!userId&&store.actorAvailable(userId)&&store.actorVersion()===epoch&&store.receiptCurrent(receipt)&&store.value(entry)===input}),[capture]);
}
