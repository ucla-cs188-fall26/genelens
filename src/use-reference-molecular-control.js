import {useLayoutEffect,useMemo,useState} from 'react';
import {prepareReferenceMolecularControl} from './reference-molecular-control.js';

// One actual Canvas incarnation. React carries only an opaque control; scalar
// points produced by it contain no coverage/lookup closure.
export function useReferenceMolecularControl({receiver,cell,actorId,enabled}){
 const owner=useMemo(()=>Symbol('reference molecular Canvas'),[]);
 const [record,setRecord]=useState(null);
 useLayoutEffect(()=>{
  if(!enabled||!receiver||!cell)return;
  let live=true,control=null;const abort=new AbortController();
  if(!receiver.readRoot(cell)){receiver.requestBody(cell);return()=>abort.abort();}
  const pending=receiver.prepareFrame(cell,owner,{signal:abort.signal});
  void(async()=>{
   let loan;
   try{
    loan=await pending;
    if(!live){loan.release();loan=null;return;}
    const preparing=prepareReferenceMolecularControl(loan,cell,{actorId,signal:abort.signal});loan=null;
    const value=await preparing;
    if(!live){value.release();return;}
    control=value;setRecord({cell,receiver,actorId,control:value});
   }catch(error){loan?.release();if(live&&error?.name!=='AbortError')setRecord({cell,receiver,actorId,error:error.message});}
  })();
  return()=>{live=false;abort.abort();control?.release();control=null;};
 },[receiver,cell,actorId,enabled,owner]);
 return enabled&&record?.cell===cell&&record.receiver===receiver&&record.actorId===actorId?record:null;
}
