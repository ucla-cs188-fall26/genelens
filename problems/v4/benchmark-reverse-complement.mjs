// Standalone Node diagnostic. No browser acceptance or storage writes.
import fs from 'node:fs/promises';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {IUPAC_COMPLEMENT} from '../../shared/coordinate-model.js';
export const oldReverse = s => s.toUpperCase().replace(/[ACGTRYSWKMBDHVN]/g,b=>IUPAC_COMPLEMENT[b]).split('').reverse().join('');
export function candidateReverse(s) {
  const upper=s.toUpperCase(), result=new Array(upper.length);
  for(let i=0;i<upper.length;i++){const base=upper[upper.length-1-i];result[i]=IUPAC_COMPLEMENT[base] || base;}
  return result.join('');
}
let codecInstance=0;
export async function codecWith(reverse) {
  const url=new URL('../../shared/editor-draft-codec.js',import.meta.url),source=await fs.readFile(url,'utf8');
  const needle="import {reverseComplement} from './model.js';";
  assert.equal(source.split(needle).length-1,1,'Exact production reverse import must occur once');
  const rewritten=source.replace(needle,'let reverseComplement;export function installReverse(fn){reverseComplement=fn;}').replace(/from\s+(['"])([^'"]+)\1/g,(_a,_q,s)=>`from ${JSON.stringify(s.startsWith('.')?new URL(s,url).href:import.meta.resolve(s))}`);
  const module=await import('data:text/javascript;base64,'+Buffer.from(rewritten+'\n// '+codecInstance++).toString('base64'));
  module.installReverse(reverse);return {module,source};
}
export function fixtures(){return [false,true].flatMap(queued=>['+','-'].map(strand=>{
  const base='ACGT'.repeat(25000),operations=[];let sequence=base;
  const edits=queued?[{start:0,end:1,sequence:'T'},{start:50,end:51,sequence:''},{start:75,end:75,sequence:'A'},...Array.from({length:5},(_,i)=>({start:100+i,end:101+i,sequence:'G'}))]:[{start:0,end:1,sequence:'T'}];
  for(const [i,payload]of edits.entries()){const expectedSequence=sequence;sequence=sequence.slice(0,payload.start)+payload.sequence+sequence.slice(payload.end);operations.push({id:`operation-${i}`,payload:{...payload,strand},expectedSequence,nextSequence:sequence});}
  const show=s=>strand==='-'?oldReverse(s):s;
  return {name:`${queued?'queued':'single'}-${strand}`,strand,draft:{sequence:show(sequence),parentSequence:show(base),time:123,message:'synthetic λ 🧬',journal:{baseSequence:base,baseRevision:4,source:{genome:'custom',chrom:'reverse-benchmark',start:0},operations}}};
}));}
export function unicodeCases(){let rng=0x56a12026;const next=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return rng>>>0;};const cases=['','ACGTRYSWKMBDHVN','acgtryswkmbdhvn','ßﬃıſ🧬\ud800!\udfff\u0000','ACGT'.repeat(25000)];for(let i=0;i<256;i++){let s='';for(let j=0,n=next()%1024;j<n;j++)s+=String.fromCharCode(next()%65536);cases.push(s);}return cases;}
export async function benchmark(){
  const hash=s=>createHash('sha256').update(s).digest('hex'),a=await codecWith(oldReverse),b=await codecWith(candidateReverse);
  for(const s of unicodeCases())assert.equal(candidateReverse(s),oldReverse(s));
  const results=[],warmupCount=5,sampleCount=40;
  const summarize=v=>{const sorted=[...v].sort((a,b)=>a-b);return {p50:sorted[Math.ceil(v.length*.5)-1],p95:sorted[Math.ceil(v.length*.95)-1],samplesMs:v};};
  const tasks=[{name:'reverse-only-100kb',old:()=>oldReverse('ACGT'.repeat(25000)),candidate:()=>candidateReverse('ACGT'.repeat(25000))}];
  for(const f of fixtures()){
    const options={strand:f.strand},legacy=JSON.stringify(f.draft),expected=a.module.encodeEditorDraftSync(f.draft,options);
    assert.equal(b.module.encodeEditorDraftSync(f.draft,options),expected);
    for(const raw of [expected,legacy]){const before=a.module.decodeEditorDraftSync(raw,options);assert.equal(before.status,'ready');assert.deepEqual(before.draft,f.draft);assert.deepEqual(b.module.decodeEditorDraftSync(raw,options),before);}
    tasks.push({name:f.name,envelopeSha256:hash(expected),old:()=>a.module.encodeEditorDraftSync(f.draft,options),candidate:()=>b.module.encodeEditorDraftSync(f.draft,options)});
  }
  for(const task of tasks){const warmup={old:[],candidate:[]},measured={old:[],candidate:[]};for(const [n,out]of [[warmupCount,warmup],[sampleCount,measured]])for(let i=0;i<n;i++){const output={};for(const key of i%2?['candidate','old']:['old','candidate']){const start=performance.now();output[key]=task[key]();out[key].push(performance.now()-start);}assert.equal(output.old,output.candidate);}results.push({name:task.name,envelopeSha256:task.envelopeSha256,warmup:Object.fromEntries(Object.entries(warmup).map(([k,v])=>[k,summarize(v)])),measured:Object.fromEntries(Object.entries(measured).map(([k,v])=>[k,summarize(v)]))});}
  return {schema:'biolens-reverse-feasibility/1',seed:0x56a12026,warmupCount,sampleCount,host:{node:process.version,v8:process.versions.v8,platform:process.platform,cpu:os.cpus()[0]?.model},source:{codecSha256:hash(a.source),modelSha256:hash(await fs.readFile(new URL('../../shared/model.js',import.meta.url))),scriptSha256:hash(await fs.readFile(new URL(import.meta.url)))},validation:{unicodeCases:unicodeCases().length,exactEnvelopes:true,legacyDecode:true},results,limitations:'Node diagnostic only, no browser latency claim. Original production reverse retained as oracle. Full codec source identical except injected reverse implementation. All measured samples retained, warmup separate; no localStorage/React/GPU.'};
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/benchmark-reverse-complement.mjs'))console.log(JSON.stringify(await benchmark(),null,2));
