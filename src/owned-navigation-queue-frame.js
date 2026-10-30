import {isClearableDirectStateQueue} from './clearable-direct-state-queue.js';
import {readOwnedOriginalNavigationPublication} from './workspace-navigation.js';
import {captureOwnedRecordedQueueCleanup} from './recorded-app-display-receiver.js';

const frames=new WeakMap(),handlers=new WeakSet(),abort=()=>new DOMException('Original queued navigation retired.','AbortError');
export const isOwnedOriginalNavigationQueueHandler=handler=>handlers.has(handler);
export function createOwnedOriginalNavigationQueueHandler(queue,dispatchPrepared){
 if(!isClearableDirectStateQueue(queue)||typeof dispatchPrepared!=='function')throw TypeError('Actual queue and opaque-cell dispatcher required.');
 const handler=(wrapper,scope)=>{const cell=enqueueOwnedOriginalNavigationPublication(queue,wrapper,scope);dispatchPrepared(cell);return cell;};handlers.add(handler);return handler;
}
// Only this adapter's actual queue transfer mints metadata. Attaching a genuine
// receipt to a caller DTO does not establish exact original-wrapper membership.
export function enqueueOwnedOriginalNavigationPublication(queue,wrapper,scope){
 if(!isClearableDirectStateQueue(queue))throw TypeError('Actual direct-state queue required.');
 const member=readOwnedOriginalNavigationPublication(wrapper,scope);if(!member)throw abort();
 const cleanup=captureOwnedRecordedQueueCleanup(member.receipt,member.kind);if(!cleanup)throw abort();
 let cell;
 try{cell=queue.enqueue(wrapper,cleanup.release);}catch(error){
  // This exact error is thrown before enqueue stores any new payload. Other
  // failures retain the physical hold rather than guessing that transfer lost.
  if(error.code==='DIRECT_STATE_QUEUE_CLOSED'){cleanup.release();throw abort();}throw error;
 }
 frames.set(cell,Object.freeze({queue,scope,kind:member.kind,receipt:member.receipt}));return cell;
}
// Ordering/cleanup identity only, never permission to read a biological source.
export function readOwnedOriginalNavigationQueueFrame(cell,queue){const record=frames.get(cell);return record?.queue===queue?record:null;}
export function isOwnedOriginalNavigationQueuePublication(cell,wrapper,scope){const record=frames.get(cell);return !!record&&record.scope===scope&&record.queue.isLatest(cell)&&record.queue.read(cell)===wrapper;}
