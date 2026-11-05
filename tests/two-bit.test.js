import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openTwoBit} from '../server/two-bit.js';

// Minimal .2bit writer (version 0, little-endian) for synthetic genomes.
function twoBit(sequences){
 const names=Object.keys(sequences),u32=value=>{const b=Buffer.alloc(4);b.writeUInt32LE(value);return b;};
 const runs=(text,test)=>{const starts=[],sizes=[];for(let i=0;i<text.length;){if(!test(text[i])){i++;continue;}const start=i;while(i<text.length&&test(text[i]))i++;starts.push(start);sizes.push(i-start);}return [u32(starts.length),...starts.map(u32),...sizes.map(u32)];};
 const records=names.map(name=>{const text=sequences[name],packed=Buffer.alloc(Math.ceil(text.length/4));
  for(let i=0;i<text.length;i++)packed[i>>2]|=('TCAG'.indexOf(text[i].toUpperCase())&3)<<(6-2*(i&3));
  return Buffer.concat([u32(text.length),...runs(text,c=>c==='N'||c==='n'),...runs(text,c=>c>='a'&&c<='z'),u32(0),packed]);});
 const index=names.map(name=>Buffer.concat([Buffer.from([name.length]),Buffer.from(name,'latin1'),Buffer.alloc(4)]));
 let offset=16+index.reduce((sum,b)=>sum+b.length,0);
 index.forEach((entry,i)=>{entry.writeUInt32LE(offset,entry.length-4);offset+=records[i].length;});
 return Buffer.concat([u32(0x1a412743),u32(0),u32(names.length),u32(0),...index,...records]);
}
const chrT='ACGTacgtNNNNNnnnTTGGccaaGATTACAgattaca'.repeat(7)+'ACG',chrU='gattacaGATTACA';

async function genomeDir(){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-2bit-'));await fs.mkdir(path.join(dir,'genomes'));await fs.writeFile(path.join(dir,'genomes','hg38.2bit'),twoBit({chrT,chrU}));return dir;}

test('two-bit reader returns every range exactly, including N runs and soft-masked repeats',async()=>{
 const dir=await genomeDir(),reader=await openTwoBit(path.join(dir,'genomes','hg38.2bit'));
 try{
  assert.ok(reader.has('chrT')&&reader.has('chrU')&&!reader.has('chrX'));
  for(let start=0;start<chrT.length;start+=3)for(const length of [1,2,5,13,40])if(start+length<=chrT.length)assert.equal(await reader.sequence('chrT',start,start+length),chrT.slice(start,start+length),`chrT ${start}+${length}`);
  assert.equal(await reader.sequence('chrU',0,chrU.length),chrU);
  await assert.rejects(reader.sequence('chrT',0,chrT.length+1),/outside/);await assert.rejects(reader.sequence('chrX',0,1),/not found/);
 }finally{await reader.close();await fs.rm(dir,{recursive:true});}
});

test('region serves base pairs from a local genome without contacting UCSC',async()=>{
 const dir=await genomeDir(),priorData=process.env.BIOLENS_DATA,priorFetch=globalThis.fetch;let upstream=0;
 process.env.BIOLENS_DATA=dir;globalThis.fetch=async()=>{upstream++;throw Error('UCSC must not be contacted');};
 try{
  const {region,localSequence}=await import('../server/genome.js?local-two-bit');
  const result=await region({genome:'hg38',chrom:'chrT',start:3,end:30,tracks:false});
  assert.equal(result.sequence,chrT.slice(3,30).toUpperCase());assert.equal(result.source,'UCSC');assert.equal(upstream,0);
  assert.equal(await localSequence('../hg38','chrT',0,4),null,'genome names cannot escape the genome directory');
  assert.equal(await localSequence('hg38','chrMissing',0,4),null,'a contig absent from the file falls back to UCSC');
 }finally{globalThis.fetch=priorFetch;if(priorData===undefined)delete process.env.BIOLENS_DATA;else process.env.BIOLENS_DATA=priorData;await fs.rm(dir,{recursive:true});}
});
