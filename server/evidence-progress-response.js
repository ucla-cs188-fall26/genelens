import {randomUUID} from 'node:crypto';
import {createEvidenceProgressWriter} from './evidence-progress-writer.js';
import {bindDependencyReadContext} from './dependency-read-context.js';

// Separate opt-in transport. The ordinary JSON responder and its existing
// error boundary remain unchanged. ALL failures after streaming starts stay
// local: a bounded incomplete frame if viable, otherwise only owned close.
export async function respondProgressiveTrack(req,res,{session,read,context=null}){
 const identity=context?.identity??session(req),controller=new AbortController(),demand=bindDependencyReadContext({principal:identity?'account:'+identity.userId:'anonymous',kind:'background',signal:controller.signal},context);
 const writer=createEvidenceProgressWriter(res,{signal:controller.signal,streamId:randomUUID(),compact:req.query?.wire==='compact'});let mappingIncomplete=false;
 const abort=()=>controller.abort();
 const cleanup=()=>{req.removeListener?.('aborted',abort);res.removeListener?.('close',abort);res.removeListener?.('finish',cleanup);};
 const closeOwned=()=>{abort();if(!res.destroyed&&!res.writableEnded){try{res.destroy();}catch{/* Never fall through to a second JSON error response. */}}};
 req.once?.('aborted',abort);res.once?.('close',abort);res.once?.('finish',cleanup);
 try{
  if(req.aborted||res.destroyed)abort();if(controller.signal.aborted){closeOwned();return;}
  const assertCurrent=()=>{if(demand.isCurrent&&!demand.isCurrent())throw new DOMException('Dependency read authority retired.','AbortError');};
  const value=await read(demand,observation=>{assertCurrent();mappingIncomplete||=observation?.page?.mappingIncomplete===true;return writer.page(observation);});assertCurrent();
  if(controller.signal.aborted){closeOwned();return;}
  if(writer.snapshot().pages===0)throw Object.assign(Error('This source did not provide an exact progressive root observation.'),{status:422});
  if(!mappingIncomplete&&value?.completeness?.complete===true&&value.truncated===false&&value.versionStatus!=='conflicting'&&Array.isArray(value.features)&&value.completeness.returned===value.features.length&&['ready','empty','complete'].includes(value.status)){
   // Normal JSON retains its original literal "not supplied". Only this wire
   // copy uses the nullable version representation required by its contract.
   const declared=Object.hasOwn(value,'sourceDate')?value.sourceDate:value.sourceVersion;
   const sourceVersion=declared==null||declared===''||declared==='not supplied'?null:declared;
   await writer.complete({...value,sourceVersion});
  }else await writer.incomplete();
 }catch(error){
  if(controller.signal.aborted||res.destroyed||writer.snapshot().phase==='failed'){closeOwned();return;}
  if(writer.snapshot().phase==='idle'&&!res.headersSent)throw error;
  try{await writer.incomplete(error);}catch{closeOwned();}
 }finally{cleanup();}
}
