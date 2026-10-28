import {OWNED_EVENT_NOTICE,OWNED_EVENT_NOTICE_ACK,OWNED_EVENT_NOTICE_UNITS,OWNED_MEMBER_NOTICE,OWNED_MEMBER_NOTICE_ACK} from '../shared/owned-event-notice.js';
const parse=JSON.parse,stringify=JSON.stringify,keys=Object.keys,has=Object.hasOwn,freeze=Object.freeze,create=Object.create;
const abort=()=>new DOMException('Owned event notice scope retired.','AbortError');
function wait(ready,signal){const value=Promise.resolve(ready);if(signal.aborted){value.catch(()=>{});return Promise.reject(abort());}return new Promise((resolve,reject)=>{const stop=()=>{signal.removeEventListener('abort',stop);reject(abort());};signal.addEventListener('abort',stop,{once:true});value.then(result=>{signal.removeEventListener('abort',stop);signal.aborted?reject(abort()):resolve(result);},error=>{signal.removeEventListener('abort',stop);reject(error);});});}
/** One credit-controlled metadata frame, not a scientific source registrar.
 * Its complete parse/ACK envelope is funded before the socket is opened. */
export async function prepareOwnedEventNoticeControl({scope,workspaceId,isCurrent,signal,onFinish=()=>{}}){
 if(typeof workspaceId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(workspaceId)||typeof isCurrent!=='function'||typeof onFinish!=='function')throw TypeError('Captured socket workspace and current owner required.');
 const controller=new AbortController();let ticket,live=true,started=false,finished=false,pending=null,capacityRetired=false;
 const current=()=>live&&!finished&&!controller.signal.aborted&&scope.ledger.owns(scope)&&isCurrent()===true&&!controller.signal.aborted;
 const finish=()=>{if(finished)return;finished=true;live=false;pending=null;controller.abort();signal?.removeEventListener('abort',retire);if(ticket){const status=ticket.snapshot().status;ticket.release();if(['admitted','retiring','released'].includes(status))ticket.finish();}onFinish();};
 const retire=reason=>{if(!live)return;if(reason==='capacity')capacityRetired=true;live=false;controller.abort();if(!started)finish();};
 const check=()=>{if(!current()){retire();throw abort();}};
 signal?.addEventListener('abort',retire,{once:true});if(signal?.aborted)retire();
 try{check();ticket=scope.ledger.request({key:scope.ledger.allocateResourceKey(),subscriber:{},priority:'evidence',reservation:{readers:0,transientBytes:8192,retainedBytes:4096,rowSlots:128,keySlots:64},onLastRelease:()=>{live=false;controller.abort();if(ticket&&!started)finish();}});await wait(ticket.ready,controller.signal);check();
  return freeze({members:true,signal:controller.signal,isCurrent:current,retiredForCapacity:()=>capacityRetired,startTransport(){check();started=true;},retire,finishTransport:finish,
   parse(raw){check();if(pending!==null||typeof raw!=='string'||raw.length>OWNED_EVENT_NOTICE_UNITS)throw Error('Owned event notice violates its single-frame envelope.');const value=parse(raw),member=value?.type===OWNED_MEMBER_NOTICE,fields=member?['type','workspaceId','revision']:['type','workspaceId','revision','eventId','eventType','echo'];if(!value||typeof value!=='object'||keys(value).length!==fields.length||!fields.every(key=>has(value,key))||value.type!==(member?OWNED_MEMBER_NOTICE:OWNED_EVENT_NOTICE)||value.workspaceId!==workspaceId||!Number.isSafeInteger(value.revision)||value.revision<1||!member&&(typeof value.eventId!=='string'||!value.eventId||value.eventId.length>80||!['view','selection','annotation','overlay','freeformAnnotation','removeFreeformAnnotation','removeAnnotation','updateAnnotation','restoreAnnotation'].includes(value.eventType)||typeof value.echo!=='boolean'))throw Error('Owned event notice does not match its socket scope.');check();pending=freeze(value);return pending;},
   acknowledge(){if(!current()||!pending)return null;const value=create(null);value.type=pending.type===OWNED_MEMBER_NOTICE?OWNED_MEMBER_NOTICE_ACK:OWNED_EVENT_NOTICE_ACK;value.revision=pending.revision;const body=stringify(value);pending=null;return body;},
  });
 }catch(error){finish();throw error;}
}
