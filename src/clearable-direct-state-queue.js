// Direct-value state transport only. This module neither admits allocations nor
// certifies a payload's source. Its caller must prehold the actual source and
// queue metadata before enqueue, and supply its exact cleanup acknowledgement.
// React actions retain a cell, never a raw payload or an updater closing over it.
const queues=new WeakSet(),cellQueues=new WeakMap(),witnesses=new WeakMap();
export const isClearableDirectStateQueue=queue=>queues.has(queue);
// This is ordering/cleanup metadata only. It grants no payload/source rights.
export function captureClearableDirectStateWitness(previewCell,localCell){
 const previewQueue=cellQueues.get(previewCell),localQueue=cellQueues.get(localCell);
 if(!previewQueue||!localQueue)throw TypeError('Exact original queue cells required.');
 const witness=Object.freeze({});witnesses.set(witness,Object.freeze({previewCell,localCell,previewQueue,localQueue}));return witness;
}
export function readLatestClearableDirectStateWitness(witness,previewQueue,localQueue){
 const record=witnesses.get(witness);
 return record&&record.previewQueue===previewQueue&&record.localQueue===localQueue&&previewQueue.isLatest(record.previewCell)&&localQueue.isLatest(record.localCell)?record:null;
}
export function createClearableDirectStateQueue(){
 const entries=new WeakMap(),cleanupPending=new Set();let latest=null,committed=null,closed=false;
 function clear(cell){
  const entry=cell&&entries.get(cell);if(!entry)return;
  entry.cleared=true;entry.value=null;
  const release=entry.release;
  // Sever the queue's own alias before handing physical cleanup to its owner.
  if(release){
   cleanupPending.add(cell);
   try{release();entry.release=null;cleanupPending.delete(cell);}catch(error){return error;}
  }
 }
 function enqueue(value,release){
  if(closed)throw Object.assign(Error('Direct state queue is closed.'),{code:'DIRECT_STATE_QUEUE_CLOSED'});
  if(release!==undefined&&typeof release!=='function')throw TypeError('Exact cleanup callback required.');
  const cell=Object.freeze({});
  entries.set(cell,{value,release:release??null,cleared:false});
  cellQueues.set(cell,queue);
  value=null;release=null;
  const previous=latest;latest=cell;
  // Ownership of the new cell is transferred even if old cleanup is pending.
  // That old debt remains observable/retryable; it cannot abort this transfer.
  if(previous!==committed)clear(previous);
  return cell;
 }
 function read(cell){const entry=cell&&entries.get(cell);return entry&&!entry.cleared?entry.value:null;}
 function action(cell){
  if(!entries.has(cell))throw TypeError('Queue cell required.');
  // The updater's closure contains only an opaque cell and this queue.
  return previous=>!closed&&latest===cell&&!entries.get(cell).cleared?cell:previous;
 }
 function commit(cell){
  if(closed)return false;
  const entry=cell&&entries.get(cell);
  // A superseded render can finish after a newer cell was enqueued. It has no
  // authority to clean that newer cell, or to become the committed payload.
  if(!entry||entry.cleared||cell!==latest)return false;
  const previous=committed;committed=cell;
  if(previous!==cell)clear(previous);
  return true;
 }
 function retryCleanup(){
  let failure;
  for(const cell of [...cleanupPending]){const error=clear(cell);failure??=error;}
  if(failure)throw failure;
 }
 function close(){
  closed=true;
  const last=latest,shown=committed;latest=null;committed=null;
  let failure;
  for(const cell of new Set([last,shown,...cleanupPending])){const error=clear(cell);failure??=error;}
  if(failure)throw failure;
 }
 function discard(cell){if(!entries.has(cell))return false;clear(cell);if(committed===cell)committed=null;if(latest===cell)latest=null;return true;}
 const queue=Object.freeze({enqueue,read,action,commit,discard,close,retryCleanup,hasPendingCleanup:()=>cleanupPending.size!==0,owns:cell=>cellQueues.get(cell)===queue,isLatest:cell=>!closed&&latest===cell&&entries.get(cell)?.cleared===false});
 queues.add(queue);return queue;
}
