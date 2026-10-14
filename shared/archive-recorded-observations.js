import {canonicalInput} from './analysis-run.js';

/** Inert recorded data only: never rebind provenance or execute a computation. */
export function mergeArchiveRecordedObservations(inherited,current){
 const records=[],identities=new Map();
 for(const collection of [inherited,current]){
  if(collection===undefined||collection===null)continue;
  if(!Array.isArray(collection))throw Error('Recorded structure observations must be an array.');
  for(const record of collection){
   if(!record||typeof record.id!=='string'||!record.id)throw Error('Recorded structure observation requires a stable identity.');
   const bytes=canonicalInput(record);
   if(identities.has(record.id)){if(identities.get(record.id)!==bytes)throw Error('Conflicting recorded structure observation identity.');continue;}
   identities.set(record.id,bytes);records.push(record);
  }
 }
 return records;
}
