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
// Private producer passes only original admitted raw inputs. Missing tile slots
// are not observed responses; public completeness/version aggregation is unchanged.
export function observedSourceVersion(track,inputs){
 if(inputs){let observed=null;for(const input of inputs){if(!input)continue;const version=observedSourceVersion(input.data);if(version===null||observed!==null&&observed!==version)return null;observed=version;}return observed;}
 if(!['consistent','verified'].includes(track?.versionStatus)||typeof track.sourceVersion!=='string'||!track.sourceVersion||track.sourceVersion==='not supplied')return null;
 for(const version of track.sourceVersions??[])if(version&&version!=='not supplied'&&version!==track.sourceVersion)return null;
 return track.sourceVersion;
}
