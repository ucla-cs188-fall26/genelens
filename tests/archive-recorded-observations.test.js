import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeArchiveRecordedObservations} from '../shared/archive-recorded-observations.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {reconstructArchiveAncestor} from '../shared/archive-ancestors.js';
import {inputHash} from '../shared/analysis-run.js';
import {initialState} from '../shared/model.js';
const observation=id=>({id,schema:'biolens-structure-correspondence/1',verification:'authoritative-query-and-coordinate-evidence',queryOrigin:{workspaceId:'original-workspace',revision:7,sequenceHash:'original-sequence'},observedRevision:8,recordedAt:'2020-01-01T00:00:00.000Z',coordinateMapHash:'original-map',mapping:{status:'partial',mapped:[],unavailable:[{reason:'unknown'}]},queryContext:{protein:'M'},status:'recorded'});
const work=()=>({id:'different-imported-workspace',state:initialState(),initial:initialState(),events:[],revision:0});
test('inert merge keeps inherited order and exact provenance, accepts key reordered duplicate, rejects ID conflict',()=>{
 const a=observation('a'),b=observation('b'),reordered=Object.fromEntries(Object.entries(a).reverse());
 assert.deepEqual(mergeArchiveRecordedObservations([a],[reordered,b]),[a,b]);assert.equal(mergeArchiveRecordedObservations([a],undefined)[0],a);
 assert.throws(()=>mergeArchiveRecordedObservations([a],[{...a,status:'invented'}]),/Conflicting/);
 assert.throws(()=>mergeArchiveRecordedObservations([], [{}]),/stable identity/);
});
test('schema1/2/3 inherited-only observations reexport as inert typed supplement with unchanged ancestors and no network',async()=>{
 const originalWork={...work(),structureCorrespondences:[observation('a')]},modern=await createProjectArchive(originalWork);
 const legacy2=structuredClone(modern);legacy2.version=4;legacy2.archive.schema='biolens-coherent-archive/2';delete legacy2.archive.valueCatalog;const {integrity,...body2}=legacy2;legacy2.integrity.digest=await inputHash(body2);await verifyProjectArchive(legacy2);
 const sections=structuredClone(modern.archive.sections);sections.document=structuredClone(originalWork);sections.results.structureCorrespondences=originalWork.structureCorrespondences;sections.results.inheritedArchive=null;
 const legacy1={schema:'biolens-coherent-archive/1',sections,replay:modern.archive.replay,checksums:Object.fromEntries(await Promise.all(Object.entries(sections).map(async([key,value])=>[key,await inputHash(value)])))};
 const originalFetch=globalThis.fetch;let calls=0;globalThis.fetch=()=>{calls++;throw Error('unexpected scientific request');};
 try{for(const previous of [legacy1,legacy2.archive,modern.archive]){
  const caller={...work(),archivedSnapshots:previous},before=structuredClone(caller),next=await createProjectArchive(caller);await verifyProjectArchive(next);
  assert.deepEqual(caller,before);assert.equal(caller.structureCorrespondences,undefined);assert.equal(next.workspace.structureCorrespondences,undefined);
  assert.deepEqual(archiveSupplement(next,'structureCorrespondences'),originalWork.structureCorrespondences);assert.deepEqual(reconstructArchiveAncestor(next.archive,next.archive.ancestorIds[0]),previous);
  const newer=await createProjectArchive({...caller,structureCorrespondences:[Object.fromEntries(Object.entries(observation('a')).reverse()),observation('b')]});await verifyProjectArchive(newer);assert.deepEqual(archiveSupplement(newer,'structureCorrespondences'),[observation('a'),observation('b')]);
  await assert.rejects(()=>createProjectArchive({...caller,structureCorrespondences:[{...observation('a'),status:'modified'}]}),/Conflicting/);
 }assert.equal(calls,0);}finally{globalThis.fetch=originalFetch;}
});
