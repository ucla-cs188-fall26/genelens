import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {readFile} from 'node:fs/promises';
import {parseGnomadNestedMetadataRow} from '../problems/v4/ancestry-mixture/parse-gnomad-nested-metadata.mjs';
import {interpretMetadataRows,verifySourceBytes,validateInterpretationOutput,boundedBytes,boundedJson,OUTPUT_DIRECTORY,EXPECTED,LIMITS,assertInterpretationAuthority,stagePaths,validateStagePathRecords,ORIGINAL_HASHES,verifyOriginalTreeHashes,createRequestedReadBudget,readReservedFile} from '../problems/v4/ancestry-mixture/interpret-gnomad-local-metadata.mjs';
const header='s\thgdp_tgp_meta\trelatedness_inference\thigh_quality';
const row=(id,project,population,quality,related)=>[id,JSON.stringify({project,population,genetic_region:null,hgdp_technical_meta:null}),JSON.stringify({related,related_samples:[]}),quality].join('\t');
test('all exact source IDs and flags counted; all declared candidate rows retained including rejected source flags',()=>{
  const text=[header,row('a','HGDP','Pima','true',false),row('b','HGDP','Maya','false',true),row('c','1KG','Colombian','true',false),row('d','synthetic_diploid_truth_sample',null,'NA',false)].join('\n');
  const value=interpretMetadataRows(text,parseGnomadNestedMetadataRow,4);assert.equal(value.counts.rows,4);assert.equal(value.counts.uniqueSourceIds,4);assert.equal(value.candidateRows.length,2);assert.deepEqual(value.candidateRows.map(item=>item.sourceSampleId),['a','b']);assert.equal(value.counts.quality.unknown,1);assert.equal(value.counts.related.true,1);assert.equal(value.candidateRows[1].highQuality,false);assert.equal('canonicalDonorId'in value.candidateRows[0],false);
});
test('malformed rows, duplicates, unknown tokens and unexpected row count fail instead of skipping',()=>{
  const valid=row('a','HGDP','Pima','true',false);
  assert.throws(()=>interpretMetadataRows([header,valid,valid].join('\n'),parseGnomadNestedMetadataRow,2),/Duplicate explicit/);
  assert.throws(()=>interpretMetadataRows([header,valid,'',valid].join('\n'),parseGnomadNestedMetadataRow,3),/Blank/);
  assert.throws(()=>interpretMetadataRows([header,row('a','HGDP','Pima','unknown',false)].join('\n'),parseGnomadNestedMetadataRow,1),/high_quality/);
  assert.throws(()=>interpretMetadataRows(header+'\n'+valid,parseGnomadNestedMetadataRow,2),/Expected 2/);
});
test('fixed source/parser pins and local output and byte bounds are explicit',async()=>{
  const parser=await readFile(new URL('../problems/v4/ancestry-mixture/parse-gnomad-nested-metadata.mjs',import.meta.url));assert.equal(createHash('sha256').update(parser).digest('hex'),EXPECTED.parserSha256);
  assert.throws(()=>verifySourceBytes(Buffer.from('wrong')),/raw metadata identity/);
  assert.equal(validateInterpretationOutput(OUTPUT_DIRECTORY),OUTPUT_DIRECTORY);assert.throws(()=>validateInterpretationOutput('D:/other'),/fixed separate/);
  assert.equal(LIMITS.raw,16*1024*1024);assert.equal(LIMITS.inflate,64*1024*1024);assert.equal(LIMITS.wallClockMs,30000);
  await assert.rejects(boundedBytes(Readable.from([Buffer.alloc(5)]),4),/bound/);assert.throws(()=>boundedJson({text:'x'.repeat(LIMITS.json)}),/2MiB/);
});
test('real null authority rejects the actual entrypoint before filesystem or worker preparation',async()=>{
  // Keep the denial fixture unapproved even after a future explicit root approval.
  // Production supervisor/guard code is mounted unchanged; only its authority is
  // replaced, so tests never invoke an approved real D: stage accidentally.
  const source=await readFile(new URL('../problems/v4/ancestry-mixture/interpret-gnomad-local-metadata.mjs',import.meta.url),'utf8');
  const declaration=/export const INTERPRETATION_AUTHORITY=[^\r\n]*;\r?\n/;
  assert.match(source,declaration);
  const fixture=source.replace(declaration,'export const INTERPRETATION_AUTHORITY=null;\n');
  const unapproved=await import('data:text/javascript;base64,'+Buffer.from(fixture).toString('base64'));
  assert.equal(unapproved.INTERPRETATION_AUTHORITY,null);let touched=false;
  assert.throws(()=>{assertInterpretationAuthority(null);touched=true;},/Approval None/);assert.equal(touched,false);
  await assert.rejects(unapproved.runApprovedInterpretation(OUTPUT_DIRECTORY),/Approval None/);
  assert.throws(()=>assertInterpretationAuthority({kind:'root-approved-local-metadata',output:OUTPUT_DIRECTORY,sourceSha256:'other'}),/Approval None/);
});
test('every original file and directory rejects reparse points before source reading',()=>{
  const paths=stagePaths(true),records=paths.map((path,index)=>({path,directory:index<3||index===paths.length-1,attributes:index<3||index===paths.length-1?16:32}));
  assert.equal(records.length,8);assert.doesNotThrow(()=>validateStagePathRecords(records,true));
  for(let index=0;index<records.length;index++){const bad=records.map(record=>({...record}));bad[index].attributes|=1024;assert.throws(()=>validateStagePathRecords(bad,true),/reparse/);}
  assert.doesNotThrow(()=>verifyOriginalTreeHashes({...ORIGINAL_HASHES}));
  for(const filename of Object.keys(ORIGINAL_HASHES))assert.throws(()=>verifyOriginalTreeHashes({...ORIGINAL_HASHES,[filename]:'wrong'}),/source pin/);
});
test('combined requested read budget reserves S+1 before open, including parser, and forbids unbounded retries',async()=>{
  const budget=createRequestedReadBudget(10);let opens=0,requested=0;
  const io={statFile:async()=>({size:4,isSymbolicLink:()=>false,isFile:()=>true}),openFile:async()=>{opens++;return {read:async(buffer,offset,length)=>{requested+=length;buffer.fill(65,0,4);return {bytesRead:4};},close:async()=>{}};}};
  assert.equal((await readReservedFile('synthetic-before',budget,io)).length,4);assert.equal((await readReservedFile('synthetic-parser',budget,io)).length,4);
  assert.equal(requested,10);assert.equal(budget.snapshot().requestedBytes,10);
  await assert.rejects(readReservedFile('synthetic-after',budget,io),/before open/);assert.equal(opens,2);
  const short={...io,openFile:async()=>({read:async()=>({bytesRead:3}),close:async()=>{}})};
  await assert.rejects(readReservedFile('short',createRequestedReadBudget(),short),/short read/);
});
