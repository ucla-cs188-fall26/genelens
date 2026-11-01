import {isEvidencePayloadOwnership} from './evidence-payload-ownership.js';

// Lifecycle mechanism only. A token is bound to evidence exclusively by the
// original admitted raw-source producer, never by a public DTO registrar.
export function createEvidenceSourceVisualEpoch({scope,controlOwnership,version,isCurrent}){
 if(!isEvidencePayloadOwnership(controlOwnership,scope)||typeof isCurrent!=='function')throw TypeError('Admitted source visual control required.');
 const control=controlOwnership.retain(),controller=new AbortController(),identity=Object.freeze({});let references=0;
 const current=()=>!controller.signal.aborted&&isCurrent()===true;
 function handle(){references++;let released=false;return Object.freeze({identity,version,retirementSignal:controller.signal,isCurrent:()=>!released&&current(),readIdentity:()=>current()?identity:null,retain(){if(released||!current())throw new DOMException('Source visual epoch retired.','AbortError');return handle();},retire(){if(!controller.signal.aborted)controller.abort();},release(){if(released)return;released=true;if(--references===0){controller.abort();control.release();}}});}
 return handle();
}
export function observedSourceVersion(track){return ['consistent','verified'].includes(track?.versionStatus)&&typeof track.sourceVersion==='string'&&track.sourceVersion&&track.sourceVersion!=='not supplied'?track.sourceVersion:null;}
