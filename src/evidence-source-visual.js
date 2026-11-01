import {isEvidencePayloadOwnership} from './evidence-payload-ownership.js';

// Lifecycle mechanism only. A token is bound to evidence exclusively by the
// original admitted raw-source producer, never by a public DTO registrar.
const epochRecords=new WeakMap();
export function createEvidenceSourceVisualEpoch({scope,controlOwnership,version,isCurrent}){
 if(!isEvidencePayloadOwnership(controlOwnership,scope)||typeof isCurrent!=='function')throw TypeError('Admitted source visual control required.');
 const control=controlOwnership.retain(),controller=new AbortController(),presentationController=new AbortController(),identity=Object.freeze({});
 const record={identity,controller,presentationController,isCurrent,references:0,presentations:0,superseded:false,successorIdentity:null,predecessor:null};
 const member=()=>!presentationController.signal.aborted&&isCurrent()===true;
 const current=()=>!record.superseded&&member();
 const hardRetire=value=>{if(!value)return;const predecessor=value.predecessor;value.predecessor=null;value.controller.abort();value.presentationController.abort();hardRetire(predecessor);};
 function handle(presentation=false){
  record.references++;if(presentation)record.presentations++;let released=false;
  const live=()=>!released&&(presentation?member():current());
  const value=Object.freeze({identity,version,get successorIdentity(){return live()?record.successorIdentity:null;},retirementSignal:presentation?presentationController.signal:controller.signal,presentationRetirementSignal:presentationController.signal,isCurrent:live,readIdentity:()=>(presentation?member():current())?identity:null,
   retain(){if(!live())throw new DOMException('Source visual epoch retired.','AbortError');return handle(presentation);},
   retainPresentation(){if(released||!current())throw new DOMException('Source visual epoch retired.','AbortError');return handle(true);},
   supersede(next){const successor=epochRecords.get(next);if(released||!current()||!successor||successor===record)throw new DOMException('Source visual successor unavailable.','AbortError');
    // Keep one actually observed predecessor and the latest candidate. An
    // unobserved intermediate producer is never a reason to erase that role.
    let predecessor=record.predecessor?.presentations>0?record.predecessor:record.presentations>0?record:null;
    record.predecessor=null;successor.predecessor=predecessor;
    record.superseded=true;record.successorIdentity=successor.identity;controller.abort();
    if(predecessor){predecessor.successorIdentity=successor.identity;if(predecessor!==record)hardRetire(record);}else hardRetire(record);
   },
   retire(){hardRetire(record);},
   release(){if(released)return;released=true;if(presentation&&--record.presentations===0&&record.superseded)hardRetire(record);if(--record.references===0){hardRetire(record);control.release();}}
  });epochRecords.set(value,record);return value;
 }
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
