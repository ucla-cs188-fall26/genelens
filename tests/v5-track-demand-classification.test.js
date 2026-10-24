import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeEvidence,recordFingerprint} from '../shared/evidence.js';
import {completeEvidence} from '../server/evidence-completion.js';
import {hasDependencyReadContext} from '../server/dependency-read-context.js';
const source=await readFile(new URL('../server/genome.js',import.meta.url),'utf8');
const start=source.indexOf('function normalizedTrackRecords('),end=source.indexOf('export async function region(');
assert.ok(start>=0&&end>start);const body=source.slice(start,end).replace('export async function trackData','async function trackData');
function fixture(renderer){const demands=[],definition={id:'catalog',sourceTrack:'provider',type:'bed',compatibility:{state:'available',renderer}},retrievalTimes=new WeakMap();
 const trackData=new Function('hasDependencyReadContext','chromosomes','catalog','ucsc','genomeId','hubSource','rows','normalizeEvidence','recordFingerprint','retrievalTimes','completeEvidence',body+'\nreturn trackData;')(hasDependencyReadContext,async()=>[{name:'chr1',size:100}],async()=>[definition],async(_endpoint,params,_ttl,demand)=>{demands.push({start:params.start,end:params.end,kind:demand.kind,principal:demand.principal,signal:demand.signal});return {provider:[{chromStart:1,chromEnd:10,name:'Observed',strand:'+'}],dataTime:'v1',...(params.end-params.start===16?{maxItemsLimit:true}:{})};},value=>value,()=>({}),value=>value.provider,normalizeEvidence,recordFingerprint,retrievalTimes,completeEvidence);
 return {demands,trackData};}
for(const renderer of ['gene','signal'])test(`actual trackData canonical ${renderer} adapter derives root class and demotes completion despite spoofed presentation kind`,async()=>{
 const f=fixture(renderer),controller=new AbortController(),observed=[];
 const value=await f.trackData('hg38','chr1',0,16,'catalog',renderer==='gene'?'signal':'genes',{onProgress:page=>observed.push({page,count:f.demands.length})},{principal:'account:canonical',kind:'background',signal:controller.signal});
 assert.equal(f.demands[0].kind,renderer==='gene'?'structure':'evidence');assert.deepEqual(f.demands.slice(1).map(x=>x.kind),['completion','completion']);assert.equal(observed[0].count,1,'initial publication precedes any child provider request');assert.equal(f.demands.length,3);assert.equal(value.completionRequests,3);assert.equal(f.demands.every(x=>x.signal===controller.signal&&x.principal==='account:canonical'),true);
});
test('ordinary actual trackData preserves complete DTO with internal root/completion scheduling only',async()=>{
 const normal=fixture('signal'),progress=fixture('signal'),a=await normal.trackData('hg38','chr1',0,16,'catalog','custom',{},{}),b=await progress.trackData('hg38','chr1',0,16,'catalog','custom',{onProgress(){}},{});
 assert.deepEqual(a,b);assert.deepEqual(normal.demands.map(x=>x.kind),['evidence','completion','completion']);
});
