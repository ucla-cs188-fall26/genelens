// One cold serialization per fresh process. No warmup, datasets or file writes.
// This isolates a candidate serializer, NOT browser input or recovery latency.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonicalInput} from '../../shared/analysis-run.js';
import {prepareEditorDraftBody} from '../../shared/editor-draft-codec.js';

const variant=process.argv[2];
if(process.argv.length!==3||!['explicit-collator','locale-compare'].includes(variant))throw Error('Choose explicit-collator or locale-compare; use a fresh process for each sample.');
const legacy=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
const base='ACGT'.repeat(25000),next='T'+base.slice(1);
const draft={sequence:next,parentSequence:base,time:123,message:'Generated cold canonicalization fixture',journal:{baseSequence:base,baseRevision:0,source:{genome:'custom',chrom:'canonical-cold',start:0},operations:[{id:'first-operation',payload:{start:0,end:1,sequence:'T',strand:'+'},expectedSequence:base,nextSequence:next}]}};
// Actual production preparation, with no canonical call before the sample.
const body=prepareEditorDraftBody(draft,{strand:'+'});
const serialize=variant==='explicit-collator'?canonicalInput:legacy;
const cpu=process.cpuUsage(),begin=performance.now();
const serialized=serialize(body);
const elapsedMs=performance.now()-begin,cpuDelta=process.cpuUsage(cpu);
// Oracle and metadata collection follow timing; never hide the first sample.
assert.equal(serialized,canonicalInput(body));assert.equal(serialized,legacy(body));
console.log(JSON.stringify({schema:'biolens-draft-cold-canonical-microbenchmark/1',variant,warmups:0,samples:1,elapsedMs,cpuUserMs:cpuDelta.user/1000,cpuSystemMs:cpuDelta.system/1000,serializedBytes:Buffer.byteLength(serialized),sha256:createHash('sha256').update(serialized).digest('hex'),node:process.version,platform:process.platform,locale:new Intl.Collator().resolvedOptions().locale,fixture:'generated100kb-forward-first-operation',scope:'Serializer only; production preparation outside timing, byte oracle after timing; not browser latency, complete codec, physical presentation or scientific acceptance.'}));
