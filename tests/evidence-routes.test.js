import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createStartupPhaseObservation} from './helpers/startup-phase-observation.js';

test('track HTTP route accepts whole-chromosome evidence and rejects unsafe coordinates', {timeout:20000}, async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-evidence-route-'));
 await mkdir(path.join(directory,'cache'));
 const seed=async(endpoint,params,value)=>{
  const url='https://api.genome.ucsc.edu/'+endpoint+'?'+Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join(';');
  await writeFile(path.join(directory,'cache',crypto.createHash('sha256').update(url).digest('hex')+'.json'),JSON.stringify({time:Date.now(),value}));
 };
 await seed('list/chromosomes',{genome:'hg38'},{chromosomes:{chr1:10000000}});
 await seed('list/chromosomes',{genome:'mm39'},{chromosomes:{chr1:10000000}});
 await seed('list/tracks',{genome:'mm39',trackLeavesOnly:1},{mm39:{testSignal:{type:'bigWig',shortLabel:'Older assembly signal',sample:'heart'}}});
 await seed('getData/track',{genome:'mm39',track:'testSignal',chrom:'chr1',start:0,end:4,maxItemsOutput:5000},{testSignal:[{start:0,end:4,value:2}]});
 await seed('list/tracks',{genome:'hg38',trackLeavesOnly:1},{hg38:{testSignal:{type:'bigWig',shortLabel:'Observed signal',longLabel:'Fixture'}}});
 await seed('getData/track',{genome:'hg38',track:'testSignal',chrom:'chr1',start:0,end:10000000,maxItemsOutput:5000},{testSignal:[{start:0,end:1,value:0},{start:9999999,end:10000000,value:-3}]});
 const hubUrl='https://example.org/hub.txt';
 await seed('list/tracks',{genome:'hg38',hubUrl,trackLeavesOnly:1},{hg38:{assay:{type:'bigWig',shortLabel:'Hub signal'},unsupported:{type:'bam',shortLabel:'Hub alignments'}}});
 await seed('list/schema',{genome:'hg38',track:'assay',hubUrl},{columns:[{name:'value',description:'Unit unspecified'}]});
 await seed('getData/track',{genome:'hg38',track:'assay',hubUrl,chrom:'chr1',start:0,end:10000000,maxItemsOutput:5000},{assay:[{start:0,end:1,value:0}]});
 const port=5400+Math.floor(Math.random()*700),base=`http://127.0.0.1:${port}/api`;
 const observation=createStartupPhaseObservation({enabled:process.env.BIOLENS_STARTUP_FIXTURE_OBSERVATION==='1',fixtureId:'evidence',write:line=>t.diagnostic(line)}),environment={...process.env,PORT:String(port),BIOLENS_DATA:directory};observation?.spawn();
 const child=spawn(process.execPath,['server/index.js'],{env:observation?observation.environment(environment):environment,stdio:'pipe'});observation?.attach(child);
 let logs='';child.stderr.on('data',chunk=>{if(observation)observation.stderr(chunk);else logs+=chunk;});
 try {
  let ready=false;
  for(let i=0;i<80;i++){if(child.exitCode!==null)throw new Error(observation?'Observed evidence server exited; see phase observation.':logs);try{observation?.healthAttempt();if((await fetch(base+'/health',{signal:AbortSignal.timeout(300)})).ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,50));}
  observation?.readiness(ready);assert.ok(ready,'server starts');
  const query='/track?genome=hg38&chrom=chr1&id=testSignal&start=0&end=10000000';
  const response=await fetch(base+query);assert.equal(response.status,200);
  const data=await response.json();assert.deepEqual(data.features.map(feature=>feature.value),[0,-3]);assert.equal(data.completeness.complete,true);
  const hubCatalog=await (await fetch(base+'/genome/hg38/tracks?'+new URLSearchParams({hubUrl}))).json();
  for(const invalidHub of ['not a URL','http://example.org/hub.txt','https://127.0.0.1/hub.txt'])assert.equal((await fetch(base+'/genome/hg38/tracks?'+new URLSearchParams({hubUrl:invalidHub}))).status,400);
  assert.equal(hubCatalog.length,2);assert.equal(hubCatalog[1].compatibility.state,'unsupported');assert.match(hubCatalog[0].id,/^hub-[a-f0-9]+\.assay$/);
  const schema=await (await fetch(base+'/genome/hg38/schema?'+new URLSearchParams({hubUrl,id:hubCatalog[0].id}))).json();assert.equal(schema.id,hubCatalog[0].id);assert.equal(schema.schema.columns[0].name,'value');
  const hubData=await (await fetch(base+'/track?'+new URLSearchParams({genome:'hg38',chrom:'chr1',start:0,end:10000000,id:hubCatalog[0].id,hubUrl}))).json();assert.equal(hubData.features[0].value,0);assert.equal(hubData.id,hubCatalog[0].id);
  for(const [start,end] of [[-1,5],[0,5000000001],[1.5,20],[20,20]])assert.equal((await fetch(base+`/track?genome=hg38&chrom=chr1&id=testSignal&start=${start}&end=${end}`)).status,400);
  const auth=await fetch(base+'/auth/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  const headers={'Content-Type':'application/json',Cookie:auth.headers.get('set-cookie').split(';')[0]};
  let work=await (await fetch(base+'/workspaces',{method:'POST',headers,body:JSON.stringify({name:'Imported signal settings'})})).json();
  const original={id:'local-signal',source:'User import',type:'bigWig',units:'counts',features:[{start:0,end:4,value:-3}],provenance:{sourceVersion:'original'}};
  const event=async(type,payload)=>{
    const response=await fetch(base+`/workspaces/${work.id}/events`,{method:'POST',headers,body:JSON.stringify({id:crypto.randomUUID(),revision:work.revision,type,payload})});
    if(response.ok)work=(await response.json()).workspace;
    return response;
  };
  assert.equal((await event('load',{genome:'custom',chrom:'local',start:0,sequence:'ACGT',tracks:[original],source:'SIMULATED'})).status,200);
  const authoritative=structuredClone(work.state.tracks[0]);
  assert.equal((await event('track',{id:original.id,scaleLock:[-2,5],features:[{value:999}],source:'forged',provenance:{sourceVersion:'forged'}})).status,200);
  assert.deepEqual(work.state.tracks[0],{...authoritative,scaleLock:[-2,5]});
  for(const scaleLock of [[1,5],[-2,-1],[0,0],['-1',5],[0,Infinity]])assert.equal((await event('track',{id:original.id,scaleLock})).status,400);
  assert.equal((await event('track',{id:original.id,pinned:'yes'})).status,400);
  assert.equal((await event('track',{id:original.id,scaleLock:null})).status,200);
  assert.deepEqual(work.state.tracks[0],{...authoritative,scaleLock:null});
  const pinned={id:'testSignal',sourceTrack:'testSignal',source:'UCSC',assembly:'hg38',sample:'brain',pinned:true,features:[]};
  assert.equal((await event('load',{genome:'custom',chrom:'local',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[pinned]})).status,200);
  const old=structuredClone(work.state.tracks[0]);
  assert.equal((await event('browse',{genome:'mm39',chrom:'chr1',start:0,end:4})).status,200);
  const addition=await event('track',{catalogSelection:true,id:'testSignal',catalogId:'testSignal',assembly:'mm39',kind:'signal'});assert.equal(addition.status,200,addition.ok?'':await addition.text());
  assert.equal(work.state.tracks.length,2);assert.deepEqual(work.state.tracks[0],old);
  const added=work.state.tracks[1];assert.match(added.id,/^source-/);assert.equal(added.catalogId,'testSignal');assert.equal(added.sourceTrack,'testSignal');assert.equal(added.assembly,'mm39');assert.equal(added.sample,'heart');assert.equal(added.features[0].value,2);
  assert.equal((await event('track',{...added,pinned:true,sample:'explicit display sample',scaleLock:[-2,5]})).status,200);
  assert.equal((await event('track',{catalogSelection:true,id:'testSignal',catalogId:'testSignal',assembly:'mm39'})).status,200);
  assert.equal(work.state.tracks.length,2);assert.equal(work.state.tracks.find(t=>t.id===added.id).sample,'explicit display sample');assert.equal(work.state.tracks.find(t=>t.id===added.id).pinned,true);assert.deepEqual(work.state.tracks.find(t=>t.id===added.id).scaleLock,[-2,5]);
  assert.equal((await event('track',{catalogSelection:true,id:'testSignal',catalogId:'testSignal',assembly:'hg38'})).status,400);
  assert.equal((await event('removeTrack',{id:added.id})).status,200);assert.deepEqual(work.state.tracks,[old]);
 } finally {try{if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}}finally{observation?.finish();}}
});
