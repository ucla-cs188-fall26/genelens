import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {classifierGenotypeQC,classifierQualityReview} from '../shared/ancestry-classifier-input.js';
import {pythonRuntime,trackPython,stopPython} from './python.js';
import {stopOwnedPythonWithDeadline} from './python-shutdown.js';
import {createClassifierStageCapture} from './classifier-stage-diagnostic.js';
import {createClassifierImportCapture} from './classifier-import-diagnostic.js';
import {createClassifierNumericCapture} from './classifier-numeric-diagnostic.js';

const defaultDirectory=fileURLToPath(new URL('../problems/v4/ancestry-reference/runtime-bundle/',import.meta.url));
const script=fileURLToPath(new URL('../problems/v4/ancestry-reference/predict-classifier.py',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function boundedFile(directory,name,limit){
 const target=path.join(directory,name),info=await stat(target);if(!info.isFile()||info.size>limit)throw new Error('Classifier evidence file exceeds bounds.');
 const bytes=await readFile(target);if(bytes.length>limit)throw new Error('Classifier evidence file exceeds bounds.');return bytes;
}

export async function ancestryClassifierMetadata({directory=defaultDirectory}={}){
 const manifest=JSON.parse(await boundedFile(directory,'model-manifest.json',65536));
 const artifactBytes=await boundedFile(directory,'classifier.npz',8388608);
 if(sha(artifactBytes)!==manifest.model?.artifactSha256)throw new Error('Classifier artifact digest mismatch.');
 const validationBytes=await boundedFile(directory,'validation.json',4194304),parityBytes=await boundedFile(directory,'numeric-parity.json',4194304),sitesBytes=await boundedFile(directory,'GRCH37.sites',500000);
 if(sha(validationBytes)!==manifest.model?.validationSha256||sha(parityBytes)!==manifest.model?.paritySha256)throw new Error('Classifier evidence digest mismatch.');
 const validation=JSON.parse(validationBytes),parity=JSON.parse(parityBytes);
 if(!manifest.model||!['id','version'].every(key=>typeof manifest.model[key]==='string'&&manifest.model[key].trim())||!['artifactSha256','validationSha256','paritySha256','markerOrderSha256'].every(key=>/^[a-f0-9]{64}$/.test(manifest.model[key])))throw new Error('Classifier model identity is invalid.');
 if(parity.goldArtifactSha256!==validation.goldArtifactSha256||parity.identityReportSha256!==validation.identityReportSha256||parity.tolerances?.atol!==1e-10||parity.tolerances?.rtol!==1e-8||parity.outcomes?.length!==3||parity.outcomes.some((item,index)=>item.fraction!==[0,.1,.25][index]||item.passed!==true||item.samples!==752))throw new Error('Classifier parity evidence is incomplete.');
 if(validation.validated!==true||parity.numericRuntimeParityVerified!==true||parity.candidateValidationSha256!==manifest.model.validationSha256||parity.candidateArtifactSha256!==manifest.model.artifactSha256||validation.artifactSha256!==manifest.model.artifactSha256||validation.markerOrderSha256!==manifest.model.markerOrderSha256)throw new Error('Classifier validation/parity chain is unavailable.');
 const lines=sitesBytes.toString('utf8').trim().split(/\r?\n/);
 if(lines.length!==23770||sha(JSON.stringify(lines))!==manifest.model.markerOrderSha256||new Set(lines).size!==23770)throw new Error('Classifier marker order mismatch.');
 const markers=lines.map(line=>{const [chrom,position,reference,alternate]=line.split(':');if(!/^(?:[1-9]|1\d|2[0-2])$/.test(chrom)||!Number.isSafeInteger(Number(position))||Number(position)<1||! /^[ACGT]$/.test(reference)||! /^[ACGT]$/.test(alternate)||reference===alternate)throw new Error('Classifier marker is invalid.');return {chrom,start:Number(position)-1,reference,alternate};});
 return {status:'ready',model:manifest.model,assembly:'hg19',labels:['AFR','AMR','EAS','EUR','SAS','UNKNOWN'],minimumCallRate:.9,markers,validationScope:validation.validationScope,meaning:'Categorical genetic-ancestry reference-group prediction, not ethnicity, genealogical ancestry or admixture percentages.'};
}

export async function runAncestryClassifier(input,{directory=defaultDirectory,python,execute,loadMetadata=ancestryClassifierMetadata}={}){
 const metadata=await loadMetadata({directory}),prepared=classifierGenotypeQC(input,metadata);
 const qualityReview=classifierQualityReview(input?.provenance);
 const method={solver:'Validated four-PC PCA + calibrated SVC reference-group classifier',assumptions:metadata.meaning};
 if(prepared.status!=='prepared')return {status:'completed',classification:'UNKNOWN',reason:prepared.reason,qc:prepared.qc,qualityReview,model:metadata.model,interpretation:metadata.meaning,...method};
 const payload={dosages:prepared.dosages,model:metadata.model,sample:input.sample};
 const operation=execute||(async body=>{
 const runtime=python?{exe:python,args:[]}:await pythonRuntime();
 return new Promise((resolve,reject)=>{
 const stageCapture=process.env.BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC==='1'?createClassifierStageCapture():null;
 const importCapture=process.env.BIOLENS_CLASSIFIER_IMPORT_DIAGNOSTIC==='1'?createClassifierImportCapture():null;
 const numericCapture=stageCapture?createClassifierNumericCapture():null,diagnosticOrigin=stageCapture?performance.now():0,hostPhases=stageCapture?[]:null;let firstStage=false,reported=false;
 const mark=event=>{if(hostPhases&&hostPhases.length<8)hostPhases.push({event,elapsedMs:performance.now()-diagnosticOrigin});};
 mark('spawn-issued');
  const child=trackPython(spawn(runtime.exe,[...runtime.args,...(importCapture?['-X','importtime']:[]),'-B',script,directory],{windowsHide:true,stdio:['pipe','pipe','pipe'],env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1'}}));
  let stdout='',stderr='',stopping=false;
  const report=outcome=>{if(!stageCapture||reported)return;reported=true;try{stageCapture.finish();numericCapture.finish();const captured=stageCapture.status();console.error('BIOLENS_CLASSIFIER_PHASE_OBSERVATION '+JSON.stringify({outcome,pid:Number.isSafeInteger(child.pid)?child.pid:null,host:hostPhases,stages:captured.records,stageInvalid:captured.invalid,stageOverflow:captured.overflow,numeric:numericCapture.status(),stack:captured.stack}));}catch{}};
  if(stageCapture)child.once('spawn',()=>mark('spawned'));
  const stop=async message=>{if(stopping)return;stopping=true;mark(message==='Classifier inference timeout.'?'timeout-fired':'stop-requested');numericCapture?.finish();clearTimeout(timer);if(stageCapture&&message==='Classifier inference timeout.'){stageCapture.finish();const captured=stageCapture.status(),last=captured.last;if(last)message+=` Diagnostic last verified stage: ${last.stage} (+${last.elapsedMs}ms).`;if(captured.stack?.length)message+=` Diagnostic Python load stack: ${captured.stack.map((frame,index)=>`${index?(frame.omittedBefore?` ... [${frame.omittedBefore} observed frame records omitted] ... `:' <- '):''}${frame.function} (${frame.module||frame.file}:${frame.line}${frame.origin?`; ${frame.origin}`:``})`).join('')}.`;}if(importCapture&&message.startsWith('Classifier inference timeout.'))importCapture.finish();try{await stopOwnedPythonWithDeadline(child,stopPython,{setTimeout,clearTimeout});mark('cleanup-confirmed');report(message.startsWith('Classifier inference timeout.')?'timeout':'stopped');if(importCapture&&message.startsWith('Classifier inference timeout.'))message+=importCapture.summary();reject(new Error(message));}catch(error){report('cleanup-unconfirmed');reject(new Error(message+' Process cleanup unconfirmed: '+error.message));}};
  const timer=setTimeout(()=>{void stop('Classifier inference timeout.');},30000);
  child.on('error',error=>{if(stopping)return;clearTimeout(timer);mark('process-error');report('process-error');reject(error);});
  child.stdout.on('data',chunk=>{if(stopping)return;stdout+=chunk;if(stdout.length>100000)void stop('Classifier output exceeds bound.');});
  child.stderr.on('data',chunk=>{if(importCapture)importCapture.feed(chunk);if(numericCapture)numericCapture.feed(chunk);if(stageCapture){stageCapture.feed(chunk);if(!firstStage&&stageCapture.status().records.length){firstStage=true;mark('first-verified-stage');}}else stderr=(stderr+chunk).slice(-2000);});
  child.on('close',code=>{mark('process-close');clearTimeout(timer);if(stopping)return;if(stageCapture){stageCapture.finish();stderr=stageCapture.status().stderr;}if(importCapture){importCapture.finish();try{console.error('BIOLENS_CLASSIFIER_IMPORT_OBSERVATION '+JSON.stringify(importCapture.status()));}catch{}}if(stageCapture&&code===0){try{console.error('BIOLENS_CLASSIFIER_STAGE_OBSERVATION '+JSON.stringify(stageCapture.status().last));}catch{}}report(code===0?'completed':'failed');if(code!==0)reject(new Error('Classifier inference failed: '+stderr));else try{resolve(JSON.parse(stdout));}catch{reject(new Error('Invalid classifier inference output.'));}});
  child.stdin.on('error',()=>{});child.stdin.end(JSON.stringify(body));
 });});
 const result=await operation(payload);
 if(!metadata.labels.includes(result.classification))throw new Error('Invalid classifier category.');
 if(result.classifierConfidence!=null&&(!Number.isFinite(result.classifierConfidence)||result.classifierConfidence<0||result.classifierConfidence>1))throw new Error('Invalid classifier confidence.');
 return {...result,status:'completed',qc:prepared.qc,qualityReview,model:metadata.model,sample:input.sample,interpretation:metadata.meaning,...method};
}
