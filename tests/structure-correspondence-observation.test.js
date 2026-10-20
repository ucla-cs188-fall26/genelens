import test from 'node:test';import assert from 'node:assert/strict';
import {initialState,applyAction} from '../shared/model.js';
import {transcriptContext} from '../shared/transcript-consequences.js';
import {captureStructureQuery,historicalStructureCorrespondences,selectHistoricalStructure} from '../shared/structure-observation.js';
import {historicalStructureEvidence} from '../shared/provider-replay.js';
import {parseGappedProteinHsps} from '../shared/protein-alignment.js';
import {recordStructureCorrespondence} from '../server/structure-correspondence.js';
import {retrieveStructureEvidence} from '../server/structure-evidence.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {archiveSupplement} from '../shared/archive-format.js';
import {decodeStructureObservation} from '../shared/structure-observation-codec.js';
const entryId='AF-Q8N158-F1',accession='Q8N158',cif='data_x\nloop_\n_pdbx_poly_seq_scheme.asym_id\n_pdbx_poly_seq_scheme.seq_id\n_pdbx_poly_seq_scheme.mon_id\nA 1 MET\nA 2 LYS\n';
const fetcher=async url=>url.includes('/api/')?Response.json([{entryId,uniprotAccession:accession,uniprotSequence:'MK',uniprotStart:1,uniprotEnd:2,cifUrl:`https://alphafold.ebi.ac.uk/files/${entryId}-model_v6.cif`}]):new Response(cif);
async function fixture(){
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'declared',start:0,sequence:'ATGAAA',source:'Declared fixture',tracks:[]}}),work={id:'structure-observation',initial:state,state:structuredClone(state),events:[],revision:0};
 const model={id:'declared-transcript',genome:'custom',chrom:'declared',strand:'+',exons:[{start:0,end:6}],cdsStart:0,cdsEnd:6},context=transcriptContext(work.state,model),query=captureStructureQuery(work,context);
 const {evidence}=await retrieveStructureEvidence(work,{accession,entryId},async()=>{},fetcher);
 return {work,query,evidence,request:{query,evidenceId:evidence.id,coordinateMapHash:evidence.coordinateMapHash}};
}
test('original A correspondence records after edit B, survives reload/archive and replays without network',async()=>{
 const {work,request,evidence}=await fixture(),event={id:'edit-B',revision:1,type:'edit',payload:{start:3,end:6,sequence:'CCC'}};work.state=applyAction(work.state,event);work.events.push(event);work.revision=1;
 const prior=globalThis.fetch;globalThis.fetch=()=>{throw Error('No network in local observation or replay');};
 try{
  const observation=await recordStructureCorrespondence(work,request,async()=>{});assert.equal(observation.queryOrigin.revision,0);assert.equal(observation.observedRevision,1);assert.equal(observation.queryContext.protein,'MK');assert.equal(observation.mapping.status,'exact-sequence');assert.equal(decodeStructureObservation(observation).mapping.mapped[1].codon,'AAA');assert.equal(work.state.sequence,'ATGCCC');assert.deepEqual(observation.retrievalOrigin,evidence.origin);
  assert.equal((await recordStructureCorrespondence(work,request,async()=>{})).id,observation.id);assert.equal(work.structureCorrespondences.length,1);
const reloaded=JSON.parse(JSON.stringify(work)),archive=await createProjectArchive(reloaded);await verifyProjectArchive(archive);assert.deepEqual(archiveSupplement(archive,'structureCorrespondences')[0],observation);
  const cutoff={revision:1,at:Date.parse(observation.recordedAt)+1};assert.deepEqual(historicalStructureCorrespondences(reloaded.structureCorrespondences,cutoff),[decodeStructureObservation(observation)]);assert.deepEqual(historicalStructureCorrespondences(reloaded.structureCorrespondences,{revision:1,at:observation.recordedAt}),[]);assert.deepEqual(historicalStructureCorrespondences(reloaded.structureCorrespondences,{revision:0,at:cutoff.at}),[]);
 }finally{globalThis.fetch=prior;}
});
test('source/artifact/alignment tampering and budgets reject without replacing saved evidence',async()=>{
 const {work,request}=await fixture();
 const badSource=structuredClone(request);badSource.query.invocation.context.sequence='ATGCCC';await assert.rejects(()=>recordStructureCorrespondence(work,badSource,async()=>{}),/history/);
 for(const query of [null,[],{},'bad', {schema:'biolens-structure-query/1',input:[]}])await assert.rejects(()=>recordStructureCorrespondence(work,{...request,query},async()=>{}),error=>error.status===400);
 const badModel=structuredClone(request);badModel.query.input.codonSourceContext.transcript.cdsEnd=3;await assert.rejects(()=>recordStructureCorrespondence(work,badModel,async()=>{}),/source/);
 const badFlank=structuredClone(request);badFlank.query.input.codonSourceContext.referenceSegments=[{genome:'custom',chrom:'declared',start:0,end:3,sequence:'CCC',sourceVersion:badFlank.query.input.codonSourceContext.source.sourceVersion}];await assert.rejects(()=>recordStructureCorrespondence(work,badFlank,async()=>{}),/source/);
 const badHash={...request,coordinateMapHash:'0'.repeat(64)};await assert.rejects(()=>recordStructureCorrespondence(work,badHash,async()=>{}),/coordinate/);
 const badAlignment=structuredClone(request);badAlignment.query.alignment={jobId:'fabricated',querySequence:'MK',accession,hsp:{id:0}};await assert.rejects(()=>recordStructureCorrespondence(work,badAlignment,async()=>{}),/Alignment/);
 await assert.rejects(()=>recordStructureCorrespondence(work,request,async()=>{},{maxBytes:1}),/budget/);assert.equal(work.structureCorrespondences,undefined);assert.equal(work.structureEvidence.length,1);
 await assert.rejects(()=>recordStructureCorrespondence(work,request,async()=>{throw Error('disk unavailable');}),/disk/);assert.deepEqual(work.structureCorrespondences,[]);
 const changed=structuredClone(work);changed.structureEvidence[0].coordinateMap.chains[0].sequence='XX';await assert.rejects(()=>recordStructureCorrespondence(changed,request,async()=>{}),/coordinate/);
});
test('failed concurrent observation persistence removes only its own entry',async()=>{
 const {work,request}=await fixture();let fail,entered;const persistenceEntered=new Promise(resolve=>entered=resolve),held=new Promise((_resolve,reject)=>fail=reject),first=recordStructureCorrespondence(work,request,()=>{entered();return held;});
 const rejected=assert.rejects(first,/first disk/);await persistenceEntered;
 const other=structuredClone(request);other.query.input.codonSourceContext.transcript.id='second-declared-model';const successful=await recordStructureCorrespondence(work,other,async()=>{});fail(Error('first disk failure'));await rejected;
 assert.deepEqual(work.structureCorrespondences.map(item=>item.id),[successful.id]);
});
test('simultaneous codec preparations append both distinct observations without stale-array overwrite',async()=>{
 const {work,request}=await fixture(),second=structuredClone(request);second.query.input.codonSourceContext.transcript.id='second-simultaneous-model';const observations=await Promise.all([recordStructureCorrespondence(work,request,async()=>{}),recordStructureCorrespondence(work,second,async()=>{})]);assert.equal(work.structureCorrespondences.length,2);assert.deepEqual(new Set(work.structureCorrespondences.map(item=>item.id)),new Set(observations.map(item=>item.id)));
});
test('historical correspondence resolves exact original artifact rather than newest same accession',()=>{
 const evidence=[{id:'old-map',coordinateMapHash:'old-hash',record:{entryId},origin:{revision:0},recordedAt:'2026-01-01T00:00:00Z'},{id:'new-map',coordinateMapHash:'new-hash',record:{entryId},origin:{revision:1},recordedAt:'2026-01-01T00:00:02Z'}];
 const observation={schema:'biolens-structure-correspondence/1',verification:'authoritative-query-and-coordinate-evidence',entryId,evidenceId:'old-map',coordinateMapHash:'old-hash',observedRevision:0,recordedAt:'2026-01-01T00:00:01Z'};
 for(const at of ['2026-01-01T00:00:01.500Z','2026-01-01T00:00:03Z']){const cutoff={revision:1,at},selected=selectHistoricalStructure(entryId,historicalStructureEvidence(evidence,cutoff),historicalStructureCorrespondences([observation],cutoff));assert.equal(selected.evidence.id,'old-map');assert.equal(selected.correspondence,observation);}
 const missing=selectHistoricalStructure(entryId,[evidence[1]],[observation]);assert.equal(missing.evidence.coordinateMapHash,undefined);assert.match(missing.evidence.content,/unavailable/);assert.equal(missing.correspondence.coordinateMapHash,'old-hash');
});
test('explicit HSP observation requires exact durable completed job and original query protein',async()=>{
 const {work,request}=await fixture(),hsp=parseGappedProteinHsps('Score = 20 bits\nQuery 1 MK 2\nSbjct 1 MK 2')[0];
 work.proteinSearchJobs=[{id:'recorded-search',status:'completed',sequence:'MK',hits:[{accession,alignments:[hsp]}]}];
 const aligned=structuredClone(request);aligned.query.alignment={jobId:'recorded-search',querySequence:'MK',accession,hsp};
 const observation=await recordStructureCorrespondence(work,aligned,async()=>{});assert.deepEqual(observation.query.alignment.hsp,hsp);
 const changed=structuredClone(aligned);changed.query.alignment.hsp.queryAligned='MP';await assert.rejects(()=>recordStructureCorrespondence(work,changed,async()=>{}),/Alignment/);
 work.proteinSearchJobs[0].sequence='MP';changed.query.alignment.querySequence='MP';await assert.rejects(()=>recordStructureCorrespondence(work,changed,async()=>{}),/original query protein/);
});
