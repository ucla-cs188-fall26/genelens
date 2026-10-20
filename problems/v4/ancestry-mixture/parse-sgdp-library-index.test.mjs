// Generated metadata only. ALL UNRUN by author; no acquisition or real-row proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {IGSR_EXACT_CANDIDATES} from './igsr-candidate-request-plan.mjs';
import {parseSGDPLibraryIndex,SGDP_INDEX_COMMIT,SGDP_INDEX_PATH,SGDP_INDEX_HEADER,SGDP_LIBRARY_IDS,SGDP_INDEX_LIMITS} from './parse-sgdp-library-index.mjs';
const row=(changes={})=>SGDP_INDEX_HEADER.map(key=>({...{'#ENA_FILE_PATH':'SIMULATED_NOT_A_READ','MD5SUM':'generated','RUN_ID':'ERR100','SAMPLE_ID':'ERS200','SAMPLE_NAME':'SAMEA300','EXPERIMENT_ID':'ERX400','LIBRARY_NAME':'LP6005441-DNA_G07'},...changes})[key]||'unused').join('\t');
function fixture(rows=[],header=SGDP_INDEX_HEADER,preamble=[]){const bytes=Buffer.from([...preamble,header.join('\t'),...rows].join('\n')+'\n');return {bytes,pin:{evidenceMode:'SIMULATED',repository:'igsr/1000Genomes_data_indexes',path:SGDP_INDEX_PATH,commit:SGDP_INDEX_COMMIT,sha256:createHash('sha256').update(bytes).digest('hex'),byteLength:bytes.length}};}
const parse=f=>parseSGDPLibraryIndex(f.bytes,f.pin),library=result=>result.libraries.find(item=>item.libraryName==='LP6005441-DNA_G07');
test('exact11 unresolved candidate libraries match existing plan without HGDP substitutions',()=>{
 assert.deepEqual(SGDP_LIBRARY_IDS,[...IGSR_EXACT_CANDIDATES.map(row=>row.sourceSampleId).filter(id=>!/^HGDP\d+$/.test(id))].sort());
 const result=parse(fixture());assert.equal(result.libraries.length,11);assert.ok(result.libraries.every(item=>item.status==='unresolved'));assert.ok(Object.values(result.claims).every(value=>value===false));assert.equal(result.source.commit,SGDP_INDEX_COMMIT);assert.equal(result.source.evidenceMode,'SIMULATED');assert.equal(result.source.contentBindingOnly,true);assert.equal(result.source.sourceOriginVerified,false);assert.equal(result.source.provenanceMeaning,'Caller-supplied descriptor and raw digest verify content binding only; remote origin is not independently authenticated by this parser.');assert.ok(Object.isFrozen(result));
 const labelled=fixture();labelled.pin.evidenceMode='ROOT_REVIEWED_METADATA';const callerLabel=parse(labelled);assert.equal(callerLabel.source.sourceOriginVerified,false);assert.equal(callerLabel.claims.sourceAuthenticity,false,'A caller label is not authenticated source origin');
});
test('declared fields preserve accession namespaces and deduplicate technical paired-file/run rows',()=>{
 const result=parse(fixture([row(),row({'#ENA_FILE_PATH':'SECOND_PAIRED_FILE'}),row({RUN_ID:'ERR101'})],SGDP_INDEX_HEADER,['##FileDate=20160811','##SAMPLE_ID=SRA/ERA sample accession'])),item=library(result);
 assert.equal(item.status,'metadata-bridge');assert.equal(item.matchedTechnicalRows,3);assert.equal(item.bridges.length,1);assert.deepEqual(item.bridges[0].runIds,['ERR100','ERR101']);assert.deepEqual(item.bridges[0].sourceLines,[4,5,6]);assert.equal(item.bridges[0].biosampleAccession,'SAMEA300');assert.equal(item.bridges[0].archivalSampleAccession,'ERS200');assert.deepEqual(item.bridges[0].sourceFields,{biosample:'SAMPLE_NAME',archivalSample:'SAMPLE_ID',library:'LIBRARY_NAME'});assert.doesNotMatch(JSON.stringify(result),/SECOND_PAIRED_FILE|SIMULATED_NOT_A_READ|HGDP00855/);
});
test('conflicting accession pairs and incomplete matched rows are explicit, never accepted donors',()=>{
 const conflict=library(parse(fixture([row(),row({SAMPLE_NAME:'SAMEA301'}),row({SAMPLE_ID:'ERS201'})])));assert.equal(conflict.status,'conflict');assert.equal(conflict.bridges.length,3);
 const unresolved=library(parse(fixture([row(),row({SAMPLE_NAME:'HGDP00855'})])));assert.equal(unresolved.status,'unresolved');assert.equal(unresolved.bridges.length,1);assert.equal(unresolved.unresolvedRows.length,1);
 for(const name of ['lp6005441-DNA_G07','LP6005441-DNA_G07 ','HGDP00855'])assert.equal(library(parse(fixture([row({LIBRARY_NAME:name})]))).status,'unresolved');
});
test('strict immutable source bytes refuse hash, provenance, malformed UTF8, BOM and arbitrary URL inputs',()=>{
 const f=fixture([row()]);for(const patch of [{commit:'a'.repeat(40)},{repository:'other/repo'},{path:'other'},{sha256:'0'.repeat(64)},{byteLength:f.bytes.length+1},{evidenceMode:'ACCEPTED_DONOR'}])assert.throws(()=>parseSGDPLibraryIndex(f.bytes,{...f.pin,...patch}));assert.throws(()=>parseSGDPLibraryIndex('https://example.invalid',f.pin));
 for(const bytes of [Buffer.from([0xc3,0x28]),Buffer.from('\ufeff'+f.bytes.toString()),Buffer.from(f.bytes.toString()+'\0')])assert.throws(()=>parseSGDPLibraryIndex(bytes,{...f.pin,byteLength:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}));
});
test('exact21-column schema refuses duplicate/reordered/missing headers and malformed row cardinality',()=>{
 for(const header of [SGDP_INDEX_HEADER.slice(1),[...SGDP_INDEX_HEADER,'EXTRA'],SGDP_INDEX_HEADER.map((key,i)=>i===1?'RUN_ID':key),[...SGDP_INDEX_HEADER].reverse()])assert.throws(()=>parse(fixture([],header)),/header/);
 for(const bad of [row()+'\textra',row().split('\t').slice(1).join('\t'),row()+'\rX'])assert.throws(()=>parse(fixture([bad])));
 const f=fixture([row()]);const bytes=Buffer.from(f.bytes.toString().replaceAll('\n','\r\n'));assert.equal(library(parseSGDPLibraryIndex(bytes,{...f.pin,byteLength:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})).status,'metadata-bridge');
});
test('input bytes rows lines and preamble are bounded without truncating accepted output',()=>{
 const f=fixture();assert.throws(()=>parseSGDPLibraryIndex(new Uint8Array(SGDP_INDEX_LIMITS.bytes+1),{...f.pin,byteLength:SGDP_INDEX_LIMITS.bytes+1}),/byte-bound/);
 assert.throws(()=>parse(fixture([],SGDP_INDEX_HEADER,Array(SGDP_INDEX_LIMITS.preambleLines+1).fill('##metadata'))));assert.throws(()=>parse(fixture(['x'.repeat(SGDP_INDEX_LIMITS.lineBytes+1)])),/line-bound/);
 assert.throws(()=>parse(fixture(Array(SGDP_INDEX_LIMITS.rows+1).fill(row()))));
});
