import {useLayoutEffect,useRef} from 'react';

// File decoding is asynchronous local authoring, not a scientific submission.
// Scope authority changes on commit, so abandoned renders cannot redirect it.
export function useScopedFileImport({scope,readOnly=false,isOwnerCurrent=()=>true,onImport,onError,parse=JSON.parse,maxBytes=Infinity,maxBytesError}){
 const requests=useRef({scope,mounted:false,generation:0});
 useLayoutEffect(()=>{
  const current=requests.current;current.scope=scope;current.mounted=!readOnly;current.generation++;
  return()=>{current.mounted=false;current.generation++;};
 },[scope,readOnly]);
 const importFile=async event=>{
  const file=event.target?.files?.[0],current=requests.current;
  if(readOnly||!file||!current.mounted||current.scope!==scope||!isOwnerCurrent())return;
  const generation=++current.generation;
  const active=()=>current.mounted&&current.scope===scope&&current.generation===generation&&isOwnerCurrent();
  try{
   if(file.size>maxBytes)throw new Error(maxBytesError||`File exceeds ${maxBytes} bytes.`);
   const text=await file.text();
   if(!active())return;
   const parsed=await parse(text,file);
   if(!active())return;
   await onImport(text,parsed);
  }catch(error){if(active())onError(error.message);}
 };
 importFile.invalidate=()=>{const current=requests.current;if(!readOnly&&current.mounted&&current.scope===scope)current.generation++;};
 return importFile;
}
