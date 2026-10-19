import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {gzipSync} from 'node:zlib';
import {mkdtemp,readFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {summarizeMetadata,collectBounded,inflateBounded,validateOutputPath,validateAncestorRecords,decodeMetadata,summaryBytes,writeExclusiveSynced,OUTPUT_DIRECTORY,RAW_LIMIT,INFLATE_LIMIT,SUMMARY_LIMIT} from '../problems/v4/ancestry-mixture/acquire-gnomad-sample-metadata.mjs';

test('metadata schema counts only declared HGDP population/quality/relatedness flags and rejects genotype tables',()=>{
  const text='s\thgdp_tgp_meta.project\thgdp_tgp_meta.population\thigh_quality\trelatedness_inference.related\nHGDP1\tHGDP\tPima\ttrue\tfalse\nLP2\tHGDP\tMaya\ttrue\ttrue\nHG3\t1KG\tColombian\ttrue\tfalse';
  const summary=summarizeMetadata(text);assert.equal(summary.counts.nativeLabelRows,2);assert.equal(summary.counts.nativeHighQualityUnrelatedFlagFalse,1);assert.deepEqual(summary.missingRequiredFields,[]);
  const unknown=summarizeMetadata('s\tpopulation\nHGDP1\tPima');assert.equal(unknown.counts.nativeLabelRows,0);assert.ok(unknown.missingRequiredFields.includes('project'));
  for(const column of ['GT','AD','PL','GQ','DP','locus','alleles','CHROM','POS'])assert.throws(()=>summarizeMetadata('s\t'+column+'\na\tvalue'),/outside metadata scope/);
  assert.throws(()=>summarizeMetadata('s\ts\na\tb'),/Duplicate/);assert.throws(()=>summarizeMetadata('s\tpopulation\na'),/width/);
});
test('stream and inflate bounds reject overshoot; strict UTF8 and bounded JSON reject malformed or large summaries',async()=>{
  assert.equal(RAW_LIMIT,8*1024*1024);assert.equal(INFLATE_LIMIT,64*1024*1024);assert.equal(SUMMARY_LIMIT,2*1024*1024);
  await assert.rejects(collectBounded(Readable.from([Buffer.alloc(5),Buffer.alloc(4)]),8),/bound/);
  assert.equal((await collectBounded(Readable.from([Buffer.alloc(8)]),8)).length,8);
  await assert.rejects(inflateBounded(gzipSync(Buffer.alloc(128)),64),/bound/);
  assert.equal((await inflateBounded(gzipSync(Buffer.from('sample')),64)).length,6);
  assert.throws(()=>decodeMetadata(Buffer.from([0xc3,0x28])),/encoded data/);
  assert.throws(()=>summaryBytes({text:'x'.repeat(SUMMARY_LIMIT)}),/2MiB/);
});
test('fixed output rejects other paths and all reparse ancestor positions including drive root',()=>{
  assert.equal(validateOutputPath('D:/BioLens-Verification-Archive/gnomad-sample-metadata-v1'),OUTPUT_DIRECTORY);
  for(const path of ['D:/','C:/BioLens-Verification-Archive/gnomad-sample-metadata-v1','D:/other','D:/BioLens-Verification-Archive/gnomad-sample-metadata-v1/child'])assert.throws(()=>validateOutputPath(path),/fixed D:/);
  const records=['D:\\','D:\\BioLens-Verification-Archive',OUTPUT_DIRECTORY].map(path=>({path,isDirectory:true,attributes:16}));
  assert.doesNotThrow(()=>validateAncestorRecords(records,true));
  for(let index=0;index<3;index++){const bad=records.map(record=>({...record}));bad[index].attributes|=1024;assert.throws(()=>validateAncestorRecords(bad,true),/Reparse/);}
  assert.throws(()=>validateAncestorRecords(records.slice(1),true),/Incomplete/);
});
test('fsynced publication is exclusive and cannot overwrite an existing artifact',async()=>{
  const directory=await mkdtemp(join(tmpdir(),'biolens-metadata-unit-')),file=join(directory,'synthetic.txt');
  try{await writeExclusiveSynced(file,Buffer.from('first'));await assert.rejects(writeExclusiveSynced(file,Buffer.from('second')),error=>error.code==='EEXIST');assert.equal(await readFile(file,'utf8'),'first');}
  finally{await unlink(file);await rmdir(directory);}
});
