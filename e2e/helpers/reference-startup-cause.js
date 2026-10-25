import assert from 'node:assert/strict';

function proofFor(row,causes){
 assert.ok(causes&&!causes.overflow,'complete bounded cause evidence required');
 const url=new URL(row.url),binding=row.delivery;
 assert.equal(row.kind,'reference');assert.equal(url.searchParams.get('context'),null);
 assert.equal(url.searchParams.get('purpose'),'transcript-flank');assert.equal(url.searchParams.get('genome'),'hg38');assert.equal(url.searchParams.get('chrom'),'chr1');
 assert.equal(url.searchParams.get('start'),'0');assert.equal(url.searchParams.get('end'),'542');
 assert.ok(binding&&binding.kind==='background'&&binding.start===0&&binding.end===542,'exact native signal binding required');
 const rows=causes.rows,find=(event,predicate)=>{const value=rows.find(value=>value.event===event&&predicate(value));assert.ok(value,'missing '+event+' for startup handover');return value;};
 const bound=value=>value.task===binding.task&&value.source===binding.source&&value.start===0&&value.end===542;
 const started=find('delivery-start',value=>bound(value)&&value.delivery===binding.delivery&&value.kind==='background');
 const retired=find('delivery-retired',value=>bound(value)&&value.delivery===binding.delivery&&value.cause==='winner-selection'&&!value.winner);
 const winner=find('delivery-chosen',value=>bound(value)&&value.kind==='foreground'&&value.winner);
 const validated=find('delivery-validated',value=>bound(value)&&value.delivery===winner.delivery);
 const foregroundCleanup=find('delivery-cleanup',value=>bound(value)&&value.delivery===winner.delivery&&value.status==='confirmed');
 const admitted=find('task-admitted',bound);
 const joined=rows.find(value=>['consumer-joined','task-created'].includes(value.event)&&bound(value)&&value.ordinary&&rows.some(ready=>ready.event==='consumer-settled'&&ready.consumer===value.consumer&&ready.ordinary&&ready.status==='ready'&&ready.start===0&&ready.end===20));assert.ok(joined,'same-task READY ordinary consumer required');
 const ready=find('consumer-settled',value=>value.consumer===joined.consumer&&value.ordinary&&value.status==='ready'&&value.start===0&&value.end===20);
 find('delivery-cleanup',value=>bound(value)&&value.delivery===binding.delivery&&value.status==='confirmed');
 assert.ok(started.index<retired.index&&validated.index<winner.index&&foregroundCleanup.index<winner.index&&winner.index<=retired.index&&winner.index<admitted.index&&joined.index<admitted.index&&admitted.index<ready.index,'actual handover ordering required');
 assert.equal(rows.some(value=>value.event==='consumer-release'&&value.consumer===joined.consumer&&value.index<ready.index),false,'consumer retired before receiving required coverage');
 return {bodyId:row.bodyId,row:structuredClone(row),task:binding.task,delivery:binding.delivery,winner:winner.delivery,consumer:joined.consumer};
}

// Every row remains in history. Only a fully proved startup winner is exceptional.
export function captureStartupReferenceProofs(records,causes){
 assert.ok(causes&&!causes.overflow,'bounded startup cause evidence required');
 const proofs=[];
 for(const row of records)if(row.aborted||row.cancelled)proofs.push(proofFor(row,causes));
 assert.equal(new Set(records.map(row=>row.bodyId)).size,records.length,'unique body history required');
 return proofs;
}

export function assertReferenceBodyHistory(records,proofs,causes,{selectedAbort=null}={}){
 assert.ok(causes&&!causes.overflow,'bounded current cause evidence required');
 assert.equal(new Set(records.map(row=>row.bodyId)).size,records.length,'unique complete body history required');
 if(selectedAbort!==null)assert.ok(records.some(row=>row.bodyId===selectedAbort),'explicitly retired selection body must remain in history');
 for(const proof of proofs){
  const row=records.find(row=>row.bodyId===proof.bodyId);assert.deepEqual(row,proof.row,'proved startup history must stay unchanged');
  const current=proofFor(row,causes);assert.equal(current.task,proof.task);assert.equal(current.delivery,proof.delivery);assert.equal(current.winner,proof.winner);assert.equal(current.consumer,proof.consumer);
 }
 for(const row of records){
  if(proofs.some(proof=>proof.bodyId===row.bodyId))continue;
  if(row.bodyId===selectedAbort){assert.equal(new URL(row.url).searchParams.get('context'),'transcript-tool');assert.equal(row.aborted,true);continue;}
  assert.equal(row.aborted,false,'unproved required body aborted: '+row.url);assert.equal(row.cancelled,false,'unproved required body canceled: '+row.url);
 }
}
