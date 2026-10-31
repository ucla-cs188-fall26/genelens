import {AUTOMATIC_CACHE_PROTOCOL} from '../shared/automatic-worker-cache-protocol.js';
import { runAutomaticAnalysisWork } from '../shared/automatic-analysis.js';
import {beginWorkerPhase,endWorkerPhase} from '../shared/phase-diagnostic.js';
import {AUTOMATIC_OUTPUT_PROTOCOL,automaticOutputConstructionWork} from '../shared/automatic-output-construction.js';
const cache=new Map();
let active=null,pendingOutput=null,cacheResetEnabled=false;
self.onmessage = ({data}) => {
  if(data.type==='automatic-cache-reset'){
    if(!cacheResetEnabled||data.protocol!==AUTOMATIC_CACHE_PROTOCOL||typeof data.nonce!=='string'||!/^[A-Za-z0-9-]{1,100}$/.test(data.nonce))return;
    if(active||pendingOutput){self.postMessage({type:'automatic-cache-busy',protocol:AUTOMATIC_CACHE_PROTOCOL,nonce:data.nonce});return;}
    const entries=cache.size;cache.clear();
    self.postMessage({type:'automatic-cache-cleared',protocol:AUTOMATIC_CACHE_PROTOCOL,nonce:data.nonce,entries});return;
  }
  if(data.type==='automatic-output-grant'||data.type==='automatic-output-reject'){
    const pending=pendingOutput;
    if(!pending||data.protocol!==AUTOMATIC_OUTPUT_PROTOCOL||data.id!==pending.id||data.key!==pending.key||data.nonce!==pending.nonce)return;
    pendingOutput=null;
    if(data.type==='automatic-output-grant')pending.send({type:'automatic-output-body',id:pending.id,key:pending.key,outputAdmission:{protocol:AUTOMATIC_OUTPUT_PROTOCOL,nonce:pending.nonce},result:pending.result});
    else pending.send({type:'automatic-output-discarded',id:pending.id,key:pending.key,outputAdmission:{protocol:AUTOMATIC_OUTPUT_PROTOCOL,nonce:pending.nonce},cancelled:true});
    return;
  }
  if(data.type==='cancel'){
    if(pendingOutput&&data.id===pendingOutput.id&&data.nonce===pendingOutput.nonce){const pending=pendingOutput;pendingOutput=null;pending.send({type:'automatic-output-discarded',id:pending.id,key:pending.key,outputAdmission:{protocol:AUTOMATIC_OUTPUT_PROTOCOL,nonce:pending.nonce},cancelled:true});return;}
    if(active&&data.id===active.id&&!active.cancelled&&(!active.admission||data.nonce===active.admission.nonce)){const task=active;task.cancelled=true;task.work.return();task.outputWork?.return();if(task.timer!==null)clearTimeout(task.timer);task.timer=setTimeout(()=>{if(active!==task)return;active=null;self.postMessage({id:task.id,key:task.key,cancelled:true,...(task.admission?{type:'automatic-output-discarded',outputAdmission:task.admission}:{})});},0);}
    return;
  }
  if(active||pendingOutput){self.postMessage({id:data.id,key:data.key,error:'Worker already has an active task.'});return;}
  const admission=data.outputAdmission;
  if(admission&&(admission.protocol!==AUTOMATIC_OUTPUT_PROTOCOL||typeof admission.nonce!=='string'||!/^[A-Za-z0-9-]{1,100}$/.test(admission.nonce))){self.postMessage({id:data.id,key:data.key,error:'Invalid owned automatic output request.'});return;}
  if(admission?.cacheProtocol===AUTOMATIC_CACHE_PROTOCOL)cacheResetEnabled=true;
  const timing=beginWorkerPhase(data.phaseDiagnostic,self);
  const send=response=>{
    const diagnostic=endWorkerPhase(timing,self);
    if(diagnostic)response.phaseDiagnostic=diagnostic;
    self.postMessage(response);
  };
  const task={id:data.id,key:data.key,timer:null,work:null,admission};active=task;
  const offer=result=>{
    task.outputWork=automaticOutputConstructionWork(result,{isCurrent:()=>active===task&&!task.cancelled});
    const advanceOutput=()=>{
      task.timer=null;if(active!==task)return;
      try{const step=task.outputWork.next();if(step.done){task.outputWork=null;active=null;pendingOutput={id:task.id,key:task.key,nonce:admission.nonce,result,counts:step.value,send};self.postMessage({type:'automatic-output-offer',id:task.id,key:task.key,outputAdmission:admission,counts:step.value});}else task.timer=setTimeout(advanceOutput,0);}
      catch(error){if(active===task){active=null;send({id:task.id,key:task.key,error:error.message,outputAdmission:admission});}}
    };
    advanceOutput();
  };
  try{task.work=runAutomaticAnalysisWork(data.input,cache,{isCurrent:()=>active===task&&!task.cancelled});}
  catch(error){active=null;send({id:data.id,key:data.key,error:error.message});return;}
  const advance=()=>{
    task.timer=null;if(active!==task)return;
    let completed=false;
    try{const step=task.work.next();if(step.done){completed=true;if(admission)offer(step.value);else{active=null;send({id:data.id,key:data.key,result:step.value});}}else task.timer=setTimeout(advance,0);}
    catch(error){if(active===task||completed){if(active===task)active=null;send({id:data.id,key:data.key,error:error.message,...(admission?{outputAdmission:admission}:{})});}}
  };
  advance();
};
