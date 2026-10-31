// Opt-in measurements only. Never inspect props, DNA, keys, targets or results.
const labels=new Set(['App','GenomeScene','Molecule','BasePairs','InlineSequenceEditor','AutomaticAnalysis']);
const types=new Set(['render','commit','worker','trigger','publication']);
const publicationStages=new Set(['enqueue','updater','commit','worker','bind']);
const publicationReasons=new Set(['ready','immediate','draft-clear','reconcile']);
const publicationIdentities=new WeakMap();
/** Identity only: never inspect or serialize any supplied object. */
export function recordPhasePublication(host,fields){
 const collector=active(host);if(!collector)return;
 try{
  if(!publicationStages.has(fields?.stage))return;
  let identities=publicationIdentities.get(collector);
  if(!identities){identities={ids:new WeakMap(),next:1};publicationIdentities.set(collector,identities);}
  const token=value=>{if(value===null)return 0;if((typeof value!=='object'&&typeof value!=='function')||value===undefined)return undefined;let id=identities.ids.get(value);if(!id){id=identities.next++;identities.ids.set(value,id);}return id;};
  const record={stage:fields.stage,operationId:operation(collector.operationId),time:host.performance.now()};
  if(publicationReasons.has(fields.reason))record.reason=fields.reason;
  for(const key of ['publisher','result','previous','returned']){const id=token(fields[key]);if(id!==undefined)record[key+'Id']=id;}
  for(const key of ['generation','requestId'])if(Number.isSafeInteger(fields[key])&&fields[key]>=0)record[key]=fields[key];
  if(typeof fields.accepted==='boolean')record.accepted=fields.accepted;
  append(collector,'publication',record);
 }catch{failure(collector);}
}
export const diagnosticTriggerLabels=new Set(['editor-range','editor-retain-begin','editor-retain-end','editor-prepare-begin','editor-prepare-end','editor-draft-publication','editor-saving','editor-submit-queue','action-pending-increment','action-dispatch','action-pending-decrement','action-journal-begin','action-journal-end','ack-recovery-begin','ack-recovery-end','ack-workspace-begin','ack-workspace-end','ack-apply-begin','ack-apply-end','automatic-result-publication','ack-draft-clear']);
for(const label of ['editor-storage-read-begin','editor-storage-read-end','editor-codec-begin','editor-codec-end','editor-storage-write-begin','editor-storage-write-end'])diagnosticTriggerLabels.add(label);
for(const stage of ['prepare','canonical','utf8','hash','envelope'])for(const edge of ['begin','end'])diagnosticTriggerLabels.add(`editor-codec-${stage}-${edge}`);
for(const label of ['automatic-enqueue-ready','automatic-enqueue-immediate','automatic-enqueue-draft-clear','automatic-enqueue-reconcile'])diagnosticTriggerLabels.add(label);
for(const label of ['reference-native-coverage-ready','reference-root-prepared','reference-receipt-enqueue','reference-main-receipt-render','reference-canvas-receipt-render','reference-canvas-frame-requested','reference-canvas-frame-captured','reference-canvas-control-prepared'])diagnosticTriggerLabels.add(label);
const operation=value=>/^(?:(?:Studio|Immersive)-(?:key|click)-\d{1,3}|operation-\d{1,3})$/.test(value||'')?value:null;
const instance=value=>['main','lens','dock'].includes(value)?value:'main';
const active=host=>host?.__BIOLENS_PHASE_DIAGNOSTIC__?.enabled===true?host.__BIOLENS_PHASE_DIAGNOSTIC__:null;
function failure(collector){try{if(!Array.isArray(collector.errors))collector.errors=[];if(collector.errors.length<20)collector.errors.push('Runtime phase diagnostic failed.');else collector.errorsDropped=(collector.errorsDropped||0)+1;}catch{}}
function append(collector,type,record){
  if(!types.has(type))return;
  if(!Array.isArray(collector.records))collector.records=[];
  collector.counts||={};collector.dropped||={};
  const index=(collector.counts[type]||0)+1;collector.counts[type]=index;
  collector.retention='first 1000 records per type; later records counted as dropped';
  if(index>1000){collector.dropped[type]=(collector.dropped[type]||0)+1;return;}
  collector.records.push({type,index,...record});
}
export function beginPhaseRender(host,component,tag='main'){
  const collector=active(host);if(!collector||!labels.has(component))return null;
  try{return {host,collector,component,instance:instance(tag),operationId:operation(collector.operationId),start:host.performance.now()};}catch{failure(collector);return null;}
}
export function endPhaseRender(token,element){
  if(!token||active(token.host)!==token.collector)return element;
  try{const end=token.host.performance.now();append(token.collector,'render',{component:token.component,instance:token.instance,operationId:token.operationId,start:token.start,end,duration:end-token.start});}catch{failure(token.collector);}
  return element;
}
export function recordPhaseCommit(host,component,tag='main'){
  const collector=active(host);if(!collector||!labels.has(component))return;
  try{append(collector,'commit',{component,instance:instance(tag),operationId:operation(collector.operationId),time:host.performance.now()});}catch{failure(collector);}
}
export function recordPhaseTrigger(host,label){
  const collector=active(host);if(!collector||!diagnosticTriggerLabels.has(label))return;
  try{append(collector,'trigger',{label,operationId:operation(collector.operationId),time:host.performance.now()});}catch{failure(collector);}
}
export function phaseDiagnosticTask(host,task){
  const collector=active(host);return collector?{...task,phaseDiagnostic:{enabled:true,operationId:operation(collector.operationId)}}:task;
}
export function beginWorkerPhase(request,host){
  if(request?.enabled!==true)return null;
  try{const received=host.performance.now();return {operationId:operation(request.operationId),workerTimeOrigin:host.performance.timeOrigin,received,computeStart:host.performance.now()};}catch{return null;}
}
export function endWorkerPhase(token,host){
  if(!token)return null;
  try{const computeEnd=host.performance.now();return {...token,computeEnd,postStart:host.performance.now(),duration:computeEnd-token.computeStart};}catch{return null;}
}
export function recordWorkerPhase(host,response){
  const collector=active(host);if(!collector)return;
  const timing=response?.phaseDiagnostic;
  if(!timing||!Number.isSafeInteger(response.id)||!['workerTimeOrigin','received','computeStart','computeEnd','postStart','duration'].every(key=>Number.isFinite(timing[key])))return;
  try{append(collector,'worker',{requestId:response.id,operationId:operation(timing.operationId),mainReceive:host.performance.now(),...Object.fromEntries(['workerTimeOrigin','received','computeStart','computeEnd','postStart','duration'].map(key=>[key,timing[key]]))});}catch{failure(collector);}
}
