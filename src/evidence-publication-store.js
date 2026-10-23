import {isEvidencePayloadOwnership} from './evidence-payload-ownership.js';
const abort=()=>new DOMException('Evidence publication owner retired.','AbortError');
const empty=snapshot=>snapshot&&typeof snapshot==='object'&&Object.isFrozen(snapshot)&&Array.isArray(snapshot.tracks)&&snapshot.tracks.length===0;
export function createEvidencePublicationStore({ledger,actorId,sessionToken,isCurrent,initialSnapshot}={}){
 const scope=Object.freeze({ledger,actorId,sessionToken});
 if(typeof isCurrent!=='function'||!ledger?.owns?.(scope)||!empty(initialSnapshot))throw TypeError('Current publication scope and immutable empty initial snapshot required.');
 const retiredSnapshot=Object.freeze({tracks:Object.freeze([]),status:'retired'}),listeners=new Set(),queue=[];
 let latest={snapshot:initialSnapshot,ownership:null,receipt:null},committed=null,active=null,connection=null,disposed=false,observerFailures=0;
 const current=()=>{try{return !disposed&&ledger.owns(scope)&&isCurrent()===true;}catch{return false;}};
 const assertCurrent=()=>{if(!current())throw abort();};
 function notify(){for(const listener of [...listeners])try{Promise.resolve(listener()).catch(()=>{observerFailures++;});}catch{observerFailures++;}}
 function disconnect(record){if(!record.active)return;record.active=false;if(connection===record)connection=null;}
 function commit(snapshot,capability){
  if(!current()||!connection||!connection.active||connection.capability!==capability||latest.snapshot!==snapshot)return false;
  if(committed?.snapshot===snapshot)return false;
  const ownership=latest.ownership?.retain()??null,old=committed;
  committed={snapshot,ownership};old?.ownership?.release();
  if(active?.published){const receipt=latest.receipt;active=null;receipt.resolve();pump();}
  return true;
 }
 function pump(){
  if(active||!current())return;
  while(queue.length){
   const entry=queue.shift();if(!entry.live)continue;
   active=entry;
   const permit=Object.freeze({
    publish({snapshot,ownership}={}){
     assertCurrent();
     if(active!==entry||!entry.live||entry.published)throw Error('Captured unused publication permit required.');
     if(entry.signal?.aborted)throw abort();
     if(!snapshot||typeof snapshot!=='object'||!Object.isFrozen(snapshot)||snapshot===latest.snapshot||!isEvidencePayloadOwnership(ownership,scope))throw TypeError('Distinct immutable snapshot and current branded ownership required.');
     let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});promise.catch(()=>{});
     const receipt={resolve,reject};
     const old=latest;latest={snapshot,ownership,receipt};entry.published=true;entry.signal?.removeEventListener('abort',entry.abort);
     old.ownership?.release();notify();return Object.freeze({committed:promise});
    },
    release(){if(!entry.live||entry.published)return;entry.live=false;entry.signal?.removeEventListener('abort',entry.abort);if(active===entry)active=null;pump();}
   });
   entry.permit=permit;entry.resolve(permit);return;
  }
 }
 function acquirePublication({signal}={}){
  assertCurrent();if(signal!==undefined&&!(signal instanceof AbortSignal))throw TypeError('Native publication AbortSignal required.');
  let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});promise.catch(()=>{});
  const entry={resolve,reject,signal,live:true,published:false,permit:null};
  entry.abort=()=>{if(!entry.live||entry.published)return;entry.live=false;signal?.removeEventListener('abort',entry.abort);reject(abort());if(active===entry)active=null;const index=queue.indexOf(entry);if(index>=0)queue.splice(index,1);pump();};
  if(signal?.aborted){entry.abort();return promise;}
  signal?.addEventListener('abort',entry.abort,{once:true});queue.push(entry);pump();return promise;
 }
 function dispose({notifySubscribers=true}={}){
  if(disposed)return;disposed=true;
  connection&&disconnect(connection);
  for(const entry of queue.splice(0)){entry.live=false;entry.signal?.removeEventListener('abort',entry.abort);entry.reject(abort());}
  if(active){active.live=false;active.signal?.removeEventListener('abort',active.abort);active=null;}
  latest.receipt?.reject(abort());latest.ownership?.release();committed?.ownership?.release();committed=null;latest={snapshot:retiredSnapshot,ownership:null,receipt:null};if(notifySubscribers)notify();listeners.clear();
 }
 return {acquirePublication,commit,dispose,
  getSnapshot:()=>latest.snapshot,
  subscribe(listener){if(typeof listener!=='function')throw TypeError('Publication listener required.');if(disposed)return ()=>{};listeners.add(listener);return ()=>listeners.delete(listener);},
  connect(token){assertCurrent();if(!token||typeof token!=='object'||connection?.active)throw Error('One committed publication connection required.');const record={token,active:true,capability:null};const capability=Object.freeze({commit:snapshot=>commit(snapshot,capability),disconnect:()=>disconnect(record)});record.capability=capability;connection=record;return capability;},
  diagnostics:()=>({pendingPublications:active?.published?1:0,waitingPublishers:queue.length,committedSnapshots:committed?1:0,disposed,observerFailures})
 };
}
