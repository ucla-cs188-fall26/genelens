// Run ONLY in an agreed quiet local benchmark window. No dependency installation
// or project writes. Explicit candidate path must belong to hash-wasm 4.12.0.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {canonicalInput} from '../../shared/analysis-run.js';
import * as baseline from '../../shared/editor-draft-codec.js';
import {reverseComplement} from '../../shared/model.js';

const modulePath=process.argv[2];
if(!modulePath)throw Error('Usage: node problems/v4/benchmark-draft-sha256.mjs ABSOLUTE_PATH_TO_PINNED_HASH_WASM_MODULE');
if(!path.isAbsolute(modulePath))throw Error('Candidate module path must be explicit and absolute');
const expectedVersion='4.12.0',seed=0x56a12026,warmupCount=20,sampleCount=200;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),encoder=new TextEncoder();
let directory=path.dirname(modulePath),pkg,packageDirectory;
for(;;){try{const found=JSON.parse(await fs.readFile(path.join(directory,'package.json'),'utf8'));if(found.name==='hash-wasm'){pkg=found;packageDirectory=directory;break;}}catch(error){if(error.code!=='ENOENT')throw error;}const parent=path.dirname(directory);if(parent===directory)throw Error('Candidate package metadata not found');directory=parent;}
assert.equal(pkg.version,expectedVersion);assert.equal(pkg.license,'MIT');
const moduleBytes=await fs.readFile(modulePath),packageBytes=await fs.readFile(path.join(packageDirectory,'package.json'));
const started=performance.now(),loaded=await import(pathToFileURL(modulePath).href),importMs=performance.now()-started;
const createSHA256=loaded.createSHA256||loaded.default?.createSHA256;assert.equal(typeof createSHA256,'function');
const initializationStart=performance.now(),hasher=await createSHA256(),initializationMs=performance.now()-initializationStart;
const candidateHash=bytes=>hasher.init().update(bytes).digest('hex');
const nobleHash=bytes=>bytesToHex(sha256(bytes));

// Inject ONLY the synchronous digest expression in an in-memory copy of today's
// codec. All preparation, canonicalization, size/depth checks and envelope bytes
// are production code. Fail rather than accidentally compare baseline to itself.
const codecURL=new URL('../../shared/editor-draft-codec.js',import.meta.url),codecSource=await fs.readFile(codecURL,'utf8');
const expression='bytesToHex(sha256(new TextEncoder().encode(canonical)))';
assert.equal(codecSource.split(expression).length-1,1,'Review changed production hash call before benchmarking');
const rewritten=codecSource.replace(expression,'candidateHash(new TextEncoder().encode(canonical))').replace(/from\s+(['"])([^'"]+)\1/g,(_all,_q,spec)=>`from ${JSON.stringify(spec.startsWith('.')?new URL(spec,codecURL).href:import.meta.resolve(spec))}`);
const candidateModule=await import('data:text/javascript;base64,'+Buffer.from(rewritten+'\nlet candidateHash;export function installCandidate(fn){candidateHash=fn;}').toString('base64'));
candidateModule.installCandidate(candidateHash);

let rng=seed;const next=()=>{rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return rng>>>0;};
const strings=['','abc','a'.repeat(100000),'\u0000\ud800\udfff\u03bb\ud83e\uddec'];
for(let i=0;i<128;i++){let text='';const length=next()%4096;for(let j=0;j<length;j++)text+=String.fromCharCode(next()%65536);strings.push(text);}
const validationHashes=[];
for(const value of strings){const bytes=encoder.encode(value),oracle=hash(bytes);assert.equal(nobleHash(bytes),oracle);const actual=candidateHash(bytes);assert.equal(typeof actual,'string','Per-edit hashing must remain synchronous');assert.equal(actual,oracle);assert.equal(candidateHash(bytes),oracle,'init must reset repeated instance state');validationHashes.push(oracle);}
assert.equal(candidateHash(encoder.encode('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');

function draft(queued,strand){const base='ACGT'.repeat(25000),operations=[];let sequence=base;
 const payloads=queued?[{start:0,end:1,sequence:'T'},{start:50,end:51,sequence:''},{start:75,end:75,sequence:'A'},...Array.from({length:5},(_,i)=>({start:100+i,end:101+i,sequence:'G'}))]:[{start:0,end:1,sequence:'T'}];
 for(const [i,p]of payloads.entries()){const expectedSequence=sequence;sequence=sequence.slice(0,p.start)+p.sequence+sequence.slice(p.end);operations.push({id:`operation-${i}`,payload:{...p,strand},expectedSequence,nextSequence:sequence});}
 const show=s=>strand==='-'?reverseComplement(s):s;
 return {sequence:show(sequence),parentSequence:show(base),time:123,message:'synthetic \u03bb \ud83e\uddec',journal:{baseSequence:base,baseRevision:4,source:{genome:'custom',chrom:'sha-benchmark',start:0},operations}};
}
const fixtures=[['single','+',false],['queued','+',true],['reverse','-',true]].map(([name,strand,queued])=>({name,strand,draft:draft(queued,strand)}));
for(const fixture of fixtures){const options={strand:fixture.strand},before=structuredClone(fixture.draft),a=baseline.encodeEditorDraftSync(fixture.draft,options),b=candidateModule.encodeEditorDraftSync(fixture.draft,options);assert.equal(b,a);assert.deepEqual(baseline.decodeEditorDraftSync(b,options).draft,fixture.draft);assert.deepEqual(candidateModule.decodeEditorDraftSync(a,options),baseline.decodeEditorDraftSync(a,options));assert.deepEqual(fixture.draft,before);const corrupt=JSON.parse(b);corrupt.integrity.digest='0'.repeat(64);assert.equal(baseline.decodeEditorDraftSync(JSON.stringify(corrupt),options).status,'invalid');assert.equal(candidateModule.decodeEditorDraftSync(JSON.stringify(corrupt),options).status,'invalid');fixture.canonicalBytes=encoder.encode(canonicalInput(baseline.prepareEditorDraftBody(fixture.draft,options)));fixture.envelopeHash=hash(encoder.encode(a));}
for(const fixture of fixtures){
 const options={strand:fixture.strand},raw=JSON.stringify(fixture.draft),reference=baseline.decodeEditorDraftSync(raw,options),candidate=candidateModule.decodeEditorDraftSync(raw,options);
 assert.equal(reference.status,'ready');assert.equal(reference.format,'legacy');assert.equal(reference.raw,raw);assert.deepEqual(reference.draft,fixture.draft);
 assert.deepEqual(candidate,reference,'Legacy decoding must preserve format, status, raw and full checkpoints');
}
assert.equal(hasher.init().update(encoder.encode('a')).update(encoder.encode('bc')).digest('hex'),hash(encoder.encode('abc')),'Multiple updates retain exact state until digest');
assert.equal(candidateHash(new Uint8Array()),hash(new Uint8Array()),'init after a split-update digest resets all state');
let deep={};for(let i=0;i<40;i++)deep={nested:deep};
const malformed=[{...fixtures[0].draft,sequence:'N'.repeat(100001)}, {...fixtures[0].draft,journal:{...fixtures[0].draft.journal,source:{genome:'custom',chrom:'sha-benchmark',start:-1}}}, {...fixtures[0].draft,sequence:'!'}, {...fixtures[0].draft,extra:deep}, {...fixtures[0].draft,message:'\u0000'.repeat(400000)}];
const fail=fn=>{try{fn();return null;}catch(error){return `${error.name}:${error.message}`;}};
for(const value of malformed){const a=fail(()=>baseline.encodeEditorDraftSync(value));assert.ok(a);assert.equal(fail(()=>candidateModule.encodeEditorDraftSync(value)),a);}
// Reusing the exact source also retains unaltered depth/serialized-length checks.
assert.match(rewritten,/boundedSerializedDraft\(/);assert.match(rewritten,/checkRawDepth\(serialized\)/);
const summarize=values=>{const sorted=[...values].sort((a,b)=>a-b);return {count:values.length,p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],samplesMs:values};};
const results=[];
for(const f of fixtures)for(const scope of ['hash-only','whole-codec']){
 const functions=scope==='hash-only'?{noble:()=>nobleHash(f.canonicalBytes),wasm:()=>candidateHash(f.canonicalBytes)}:{noble:()=>baseline.encodeEditorDraftSync(f.draft,{strand:f.strand}),wasm:()=>candidateModule.encodeEditorDraftSync(f.draft,{strand:f.strand})};
 const warmup={noble:[],wasm:[]},measured={noble:[],wasm:[]};
 for(const [count,target]of [[warmupCount,warmup],[sampleCount,measured]])for(let i=0;i<count;i++){const outputs={};for(const name of i%2?['wasm','noble']:['noble','wasm']){const start=performance.now();outputs[name]=functions[name]();target[name].push(performance.now()-start);}assert.equal(outputs.wasm,outputs.noble);}
 results.push({fixture:f.name,scope,inputBytes:f.canonicalBytes.length,envelopeHash:f.envelopeHash,warmup:Object.fromEntries(Object.entries(warmup).map(([k,v])=>[k,summarize(v)])),measured:Object.fromEntries(Object.entries(measured).map(([k,v])=>[k,summarize(v)]))});
}
console.log(JSON.stringify({schema:'biolens-sha-feasibility/1',seed,warmupCount,sampleCount,candidate:{modulePath,version:pkg.version,license:pkg.license,moduleSha256:hash(moduleBytes),packageSha256:hash(packageBytes),importMs,initializationMs},source:{codec:fileURLToPath(codecURL),sha256:hash(codecSource)},host:{node:process.version,v8:process.versions.v8,platform:process.platform,arch:process.arch,release:os.release(),cpu:os.cpus()[0]?.model,logicalCpus:os.cpus().length},validation:{unicodeCases:strings.length,inputDigestSetHash:hash(JSON.stringify(validationHashes)),malformedCases:malformed.length,exactEnvelope:true},results,limitations:'Node diagnostic only; no browser/input/GPU acceptance. Whole codec excludes localStorage and React. All measured samples retained including first; warmup and library initialization separate. No source/dependency/storage writes. Validation and equality comparisons outside timed spans.'},null,2));
