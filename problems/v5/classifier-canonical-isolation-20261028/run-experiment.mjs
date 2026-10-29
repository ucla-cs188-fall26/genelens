// Controlled experiment; never imported by the application or normal verifier.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runAncestryClassifier,ancestryClassifierMetadata} from '../../../server/ancestry-classifier.js';
import {trackPython,stopPython} from '../../../server/python.js';
import {stopOwnedPythonWithDeadline} from '../../../server/python-shutdown.js';
import {createClassifierStageCapture} from '../../../server/classifier-stage-diagnostic.js';
import {createClassifierImportCapture} from '../../../server/classifier-import-diagnostic.js';
import {packClassifierInput} from '../../../shared/ancestry-classifier-input.js';

const [python,siteDirectory,output,arm='both']=process.argv.slice(2);
assert.ok(python&&siteDirectory&&output,'Explicit selected interpreter, managed site and NEW output file required.');
assert.ok(['both','inherited','isolated'].includes(arm),'Explicit diagnostic arm must be supported.');
const root=fileURLToPath(new URL('../../../',import.meta.url));
const bootstrap=fileURLToPath(new URL('./bootstrap.py',import.meta.url));
const reference=JSON.parse(await readFile(new URL('../../../e2e/helpers/public-reference-HG00096.json',import.meta.url),'utf8'));
const metadata=await ancestryClassifierMetadata();
const input=await packClassifierInput({schema:'biolens-ancestry-classifier-input/1',model:metadata.model,sample:reference.sample,assembly:'hg19',genotypes:metadata.markers.map((marker,index)=>({...marker,dosage:reference.dosages[index],sourceVersion:'public-peddy:'+reference.upstreamCommit}))},metadata);
const report={qualification:'Changed-environment diagnostic only. Original selected executable/source/model/QC/30s deadline retained; not normal application or full parity acceptance.',arms:[]};
for(const mode of ['inherited','isolated']){
 if(arm!=='both'&&mode!==arm)continue;
 const row={mode,spawned:false},stage=createClassifierStageCapture(),imports=createClassifierImportCapture();
 const begin=performance.now();
 try{
  const result=await runAncestryClassifier(input,{execute:body=>new Promise((resolve,reject)=>{
   const args=[...(mode==='isolated'?['-I','-S']:[]),'-X','importtime','-B',bootstrap,'--mode',mode,'--site',path.resolve(siteDirectory)];
   const spawnedAt=performance.now();const child=trackPython(spawn(python,args,{cwd:root,windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC:'1',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1'}}));
   row.spawned=true;let stdout='',tail='',stopping=false;
   const stop=async message=>{if(stopping)return;stopping=true;clearTimeout(timer);try{await stopOwnedPythonWithDeadline(child,stopPython,{setTimeout,clearTimeout});reject(new Error(message));}catch(error){reject(new Error(message+' Cleanup: '+error.message));}};
   const timer=setTimeout(()=>void stop('Original 30000ms inference deadline exceeded.'),30000);
   child.stdout.on('data',chunk=>{if(stopping)return;stdout+=chunk;if(stdout.length>100000)void stop('Original output bound exceeded.');});
   child.stderr.on('data',chunk=>{stage.feed(chunk);imports.feed(chunk);tail=(tail+chunk).slice(-8192);});
   child.on('error',error=>{if(!stopping){clearTimeout(timer);reject(error);}});
   child.on('close',code=>{clearTimeout(timer);row.processMs=performance.now()-spawnedAt;
    for(const line of tail.split(/\r?\n/)){const prefix='BIOLENS_SITE_EXPERIMENT_END ';if(line.startsWith(prefix)){try{row.processObservation=JSON.parse(line.slice(prefix.length));}catch{}}}
    if(stopping)return;if(code!==0){reject(new Error('Original script exited '+code));return;}
    try{resolve(JSON.parse(stdout));}catch{reject(new Error('Original stdout JSON invalid.'));}
   });child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(body));
  })});
  row.originalResult={classification:result.classification,confidence:result.classifierConfidence,reason:result.reason,qc:result.qc};
  assert.equal(row.spawned,true,'QC must actually dispatch original inference.');
  assert.equal(result.classification,'EUR');assert.equal(result.qc.matchedMarkers,23770);
  assert.ok(Math.abs(result.classifierConfidence-.9957118549752025)<=1e-10);
  row.passed=true;row.classification=result.classification;row.confidence=result.classifierConfidence;
 }catch(error){row.passed=false;row.error=error.message;}
 stage.finish();imports.finish();const observed=stage.status();
 row.totalMs=performance.now()-begin;row.lastStage=observed.last;row.stack=observed.stack;row.stageInvalid=observed.invalid;row.imports=imports.status();report.arms.push(row);
 process.stdout.write(JSON.stringify({mode,passed:row.passed,totalMs:row.totalMs,error:row.error,reason:row.originalResult?.reason,lastStage:row.lastStage,process:row.processObservation})+'\n');
}
await writeFile(output,JSON.stringify(report,null,2),{flag:'wx'});
if(report.arms.some(row=>!row.passed))process.exitCode=1;
