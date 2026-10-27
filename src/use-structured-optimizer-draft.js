import {useInsertionEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';
/** Shared presentation mechanics only; parent input scope still owns every write. */
export function useStructuredOptimizerDraft({componentKey,input,owner,userId,sourceContext,inputScope,fragmentBuffer,presentationContext,isPresentationCurrent,readOnly=false,onChange}){
 const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion),{workingSequence,...source}=sourceContext??{},sourceKey=JSON.stringify(source),lifetime=useMemo(()=>({}),[epoch,input,owner,userId,sourceKey,workingSequence,inputScope?.owner,presentationContext,readOnly]),committed=useRef(null),delegate=useRef(null),[localStored,setLocalStored]=useState(null);
 useInsertionEffect(()=>{committed.current=lifetime;return()=>{if(committed.current===lifetime)committed.current=null;};},[lifetime]);
 useInsertionEffect(()=>{const value={owner:lifetime,onChange};delegate.current=value;return()=>{if(delegate.current===value)delegate.current=null;};},[lifetime,onChange]);
 const stored=fragmentBuffer?fragmentBuffer.read(componentKey):localStored,local=stored&&(fragmentBuffer||stored.owner===lifetime)?stored:{owner:lifetime},available=typeof userId==='string'&&!!userId&&workspaceFieldStore.actorAvailable(userId);
 function current(){const {workingSequence:sequence,...now}=sourceContext??{};return committed.current===lifetime&&!readOnly&&available&&workspaceFieldStore.actorAvailable(userId)&&workspaceFieldStore.actorVersion()===epoch&&sequence===workingSequence&&JSON.stringify(now)===sourceKey&&inputScope?.isCurrent?.()===true&&(presentationContext===undefined||isPresentationCurrent?.(presentationContext)===true);}
 function save(next){if(!current())return;const value={...next,owner:lifetime,token:fragmentBuffer?.editToken||local.token||{}};if(fragmentBuffer)fragmentBuffer.write(componentKey,value);else setLocalStored(value);}
 function change(patch){save({...local,...patch,error:null});}
 function publishInputDraft(text){if(current()&&text!==input&&delegate.current?.owner===lifetime)delegate.current.onChange(text,current,{primerEditToken:fragmentBuffer?.editToken||local.token});}
 return {local,current,save,change,publishInputDraft,available};
}
