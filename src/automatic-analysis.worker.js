import { runAutomaticAnalysis } from '../shared/automatic-analysis.js';
import {beginWorkerPhase,endWorkerPhase} from '../shared/phase-diagnostic.js';
const cache=new Map();
self.onmessage = ({data}) => {
  const timing=beginWorkerPhase(data.phaseDiagnostic,self);
  const send=response=>{
    const diagnostic=endWorkerPhase(timing,self);
    if(diagnostic)response.phaseDiagnostic=diagnostic;
    self.postMessage(response);
  };
  try { send({id:data.id,key:data.key,result:runAutomaticAnalysis(data.input,cache)}); }
  catch(error) { send({id:data.id,key:data.key,error:error.message}); }
};
