const components=new Set(['App','GenomeScene','InlineSequenceEditor']);
const triggers=new Set(['editor-range','editor-retain-begin','editor-retain-end','editor-draft-publication','editor-saving','editor-submit-queue','action-pending-increment','action-dispatch','action-pending-decrement','automatic-result-publication','ack-draft-clear']);
export function recordDiagnosticTrigger(host,label){
  const collector=host?.__BIOLENS_COMMIT_DIAGNOSTIC__;
  if(collector?.enabled!==true||!triggers.has(label))return;
  if(!Array.isArray(collector.triggers))collector.triggers=[];
  const operationId=/^(Studio|Immersive)-(key|click)-\d{1,3}$/.test(collector.operationId||'')?collector.operationId:null;
  const index=(collector.triggerCount||0)+1;collector.triggerCount=index;
  const record={label,operationId,index,time:host.performance.now(),mark:`biolens-trigger:${label}:${operationId||'outside'}:${index}`};
  collector.triggers.push(record);
  while(collector.triggers.length>1000){host.performance.clearMarks(collector.triggers.shift().mark);collector.triggersDropped=(collector.triggersDropped||0)+1;}
  host.performance.mark(record.mark,{detail:{label,operationId,index,now:record.time}});
}
/** Optional timing evidence only: no props, sequences, targets or setState. */
export function recordDiagnosticCommit(host,component,instance='main'){
  const collector=host?.__BIOLENS_COMMIT_DIAGNOSTIC__;
  if(collector?.enabled!==true||!components.has(component))return;
  if(!Array.isArray(collector.records))collector.records=[];
  const limit=1000;
  const operation=/^(Studio|Immersive)-(key|click)-\d{1,3}$/.test(collector.operationId||'')?collector.operationId:null;
  const tag=['main','lens','dock'].includes(instance)?instance:'main';
  const index=(Number.isSafeInteger(collector.count)?collector.count:0)+1;collector.count=index;
  const record={component,instance:tag,operationId:operation,index,time:host.performance.now()};
  record.mark=`biolens-commit:${component}:${tag}:${operation||'outside'}:${index}`;
  collector.records.push(record);
  while(collector.records.length>limit){const old=collector.records.shift();host.performance.clearMarks(old.mark);collector.dropped=(collector.dropped||0)+1;}
  host.performance.mark(record.mark,{detail:{component,instance:tag,operationId:operation,index,now:record.time}});
}
