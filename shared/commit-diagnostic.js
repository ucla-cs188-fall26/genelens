const components=new Set(['App','GenomeScene','InlineSequenceEditor']);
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
