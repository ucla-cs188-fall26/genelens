import {recordDiagnosticTrigger} from '../shared/commit-diagnostic.js';
import {useLayoutEffect,useState} from 'react';
import {prepareReferenceMolecularControl} from './reference-molecular-control.js';

// One actual Canvas incarnation. React carries only an opaque control; scalar
// points produced by it contain no coverage/lookup closure.
export function useReferenceMolecularControl({receiver,cell,actorId,enabled}){
 const [record,setRecord]=useState(null);
 const prepared=enabled&&receiver&&cell?receiver.readPreparedMolecularControl?.(cell,actorId):null;
 useLayoutEffect(()=>enabled&&receiver?receiver.requestMolecularControl(Symbol('actual molecular Canvas')):undefined,[receiver,enabled]);
 // Diagnostic presence only: never probe permission or mutate the pending cell.
 if(enabled&&receiver&&cell&&record?.cell!==cell)recordDiagnosticTrigger(globalThis.window,'reference-canvas-receipt-render');
 useLayoutEffect(()=>{
  if(!enabled||!receiver||!cell)return;
  const incoming=receiver.claimPreparedMolecularControl?.(cell,actorId);
  if(incoming)return()=>receiver.releasePreparedMolecularControl(cell,incoming);
  const owner=Symbol('reference molecular setup');
  let live=true,control=null;const abort=new AbortController();
  if(!receiver.readRoot(cell)){receiver.requestBody(cell);return()=>abort.abort();}
  recordDiagnosticTrigger(globalThis.window,'reference-canvas-frame-requested');
  const pending=receiver.prepareFrame(cell,owner,{signal:abort.signal});
  void(async()=>{
   let loan;
   try{
    loan=await pending;
    if(!live){loan.release();loan=null;return;}
    recordDiagnosticTrigger(globalThis.window,'reference-canvas-frame-captured');
    const preparing=prepareReferenceMolecularControl(loan,cell,{actorId,signal:abort.signal});loan=null;
    const value=await preparing;
    if(!live){value.release();return;}
    recordDiagnosticTrigger(globalThis.window,'reference-canvas-control-prepared');
    control=value;setRecord({cell,receiver,actorId,control:value});
   }catch(error){loan?.release();if(live&&error?.name!=='AbortError')setRecord({cell,receiver,actorId,error:error.message});}
  })();
  return()=>{live=false;abort.abort();control?.release();control=null;};
 },[receiver,cell,actorId,enabled]);
 return prepared??(enabled&&record?.cell===cell&&record.receiver===receiver&&record.actorId===actorId?record:null);
}
