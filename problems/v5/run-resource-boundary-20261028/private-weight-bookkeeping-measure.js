// Diagnostic ONLY: uncontrolled Node host, not browser/hardware p95 evidence.
import {createWorkspaceFieldStore} from '../../../shared/workspace-field-store.js';
const result={hits:Array.from({length:2000},(_,index)=>({start:index,end:index+1,strand:'+',sequence:'A',unknown:{retained:'original-'+index,values:[1,null,true]}}))};
function measured(panel){const store=createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:()=>null,setItem(){}})});store.activateActor('u');const entry=store.acquire('A',panel,'result',null),samples=[];for(let i=0;i<6;i++){const start=performance.now();store.set(entry,result);const elapsed=performance.now()-start;if(i>=2)samples.push(elapsed);}return{bytes:entry.bytes,measurement:!!entry.privateRunMeasurement,samplesMs:samples.map(value=>Number(value.toFixed(3)))};}
const originalWeight=measured('baseline:tool:motif'),privateWeight=measured('optimization:tool:motif');
if(originalWeight.bytes!==privateWeight.bytes)throw Error('Original byte weights changed.');
process.stdout.write(JSON.stringify({scope:'uncontrolled Node diagnostic; extra serialized-text scan+SHA256 only; no timing gate closure',node:process.version,originalWeight,privateWeight})+'\n');
