import {ancestryClassifierMetadata} from '../../server/ancestry-classifier.js';
import {packClassifierInput} from '../../shared/ancestry-classifier-input.js';
let pending;
export function classifierParityFixture(){
 if(!pending)pending=(async()=>{
  const metadata=await ancestryClassifierMetadata();
  const raw={schema:'biolens-ancestry-classifier-input/1',model:metadata.model,sample:'EXPLICIT-SYNTHETIC-UI-FIXTURE-NOT-A-PERSON',assembly:'hg19',genotypes:metadata.markers.map(marker=>({...marker,dosage:0,sourceVersion:'synthetic-ui-parity-v1',sourceTrack:'synthetic-ui-fixture'}))};
  return {metadata,input:await packClassifierInput(raw,metadata)};
 })();
 return pending;
}
