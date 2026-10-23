import { runAutomaticAnalysisWork } from '../shared/automatic-analysis.js';
import {beginWorkerPhase,endWorkerPhase} from '../shared/phase-diagnostic.js';
const cache=new Map();
let active=null;
self.onmessage = ({data}) => {
  if(data.type==='cancel'){
    if(active&&data.id===active.id&&!active.cancelled){const task=active;task.cancelled=true;task.work.return();if(task.timer!==null)clearTimeout(task.timer);task.timer=setTimeout(()=>{if(active!==task)return;active=null;self.postMessage({id:task.id,key:task.key,cancelled:true});},0);}
    return;
  }
  if(active){self.postMessage({id:data.id,key:data.key,error:'Worker already has an active task.'});return;}
  const timing=beginWorkerPhase(data.phaseDiagnostic,self);
  const send=response=>{
    const diagnostic=endWorkerPhase(timing,self);
    if(diagnostic)response.phaseDiagnostic=diagnostic;
    self.postMessage(response);
  };
  const task={id:data.id,key:data.key,timer:null,work:null};active=task;
  try{task.work=runAutomaticAnalysisWork(data.input,cache,{isCurrent:()=>active===task&&!task.cancelled});}
  catch(error){active=null;send({id:data.id,key:data.key,error:error.message});return;}
  const advance=()=>{
    task.timer=null;if(active!==task)return;
    let completed=false;
    try{const step=task.work.next();if(step.done){completed=true;active=null;send({id:data.id,key:data.key,result:step.value});}else task.timer=setTimeout(advance,0);}
    catch(error){if(active===task||completed){if(active===task)active=null;send({id:data.id,key:data.key,error:error.message});}}
  };
  advance();
};
