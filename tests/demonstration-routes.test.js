import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createStartupPhaseObservation} from './helpers/startup-phase-observation.js';
test('public demo and trusted load use bundled data and reject client replacements',async t=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-demo-route-'));
 const observation=createStartupPhaseObservation({enabled:process.env.BIOLENS_STARTUP_FIXTURE_OBSERVATION==='1',fixtureId:'demo',write:line=>t.diagnostic(line)}),environment={...process.env,HOST:'127.0.0.1',PORT:'0',BIOLENS_DATA:directory};observation?.spawn();
 const child=spawn(process.execPath,['server/index.js'],{env:observation?observation.environment(environment):environment,stdio:'pipe'});observation?.attach(child);
 let logs='',stdout='',base=null;child.stderr.on('data',chunk=>{if(observation)observation.stderr(chunk);else logs+=chunk;});child.stdout.on('data',chunk=>{stdout=(stdout+chunk).slice(-8192);const match=stdout.match(/BioLens server listening on http:\/\/127\.0\.0\.1:(\d+)/);if(match)base=`http://127.0.0.1:${match[1]}/api`;});
 t.after(async()=>{try{if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited;}await rm(directory,{recursive:true,force:true});}finally{observation?.finish();}});
 let ready=false;
 for(let n=0;n<100;n++){try{if(base){observation?.healthAttempt();ready=(await fetch(base+'/health')).ok;}}catch{}if(ready)break;await new Promise(resolve=>setTimeout(resolve,50));}
 observation?.readiness(ready);assert.ok(ready,observation?'Demo readiness not reached; see phase observation.':logs);
 const demoResponse=await fetch(base+'/demo');assert.equal(demoResponse.status,200);const demo=await demoResponse.json();assert.equal(demo.source,'UCSC');assert.equal(demo.genome,'hg38');
 const guest=await fetch(base+'/auth/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),cookie=guest.headers.get('set-cookie').split(';')[0];
 const headers={'Content-Type':'application/json',Cookie:cookie};
 const created=await (await fetch(base+'/workspaces',{method:'POST',headers,body:JSON.stringify({name:'Demo API test'})})).json();
 const response=await fetch(`${base}/workspaces/${created.id}/events`,{method:'POST',headers,body:JSON.stringify({id:'demo-load',revision:created.revision,type:'load',payload:{demonstration:true,sequence:'FAKE',genome:'evil',tracks:[{id:'invented'}]}})});
 assert.equal(response.status,200);const loaded=(await response.json()).workspace;
 assert.equal(loaded.state.sequence,demo.sequence);assert.equal(loaded.state.chrom,'chr11');assert.equal(loaded.state.tracks.length,2);
 assert.equal(loaded.state.sourceManifest.resolvedTranscript.id,'NM_000518.5');assert.equal(loaded.state.sourceManifest.hashAlgorithm,'SHA-256');assert.equal(loaded.state.sourceManifest.representation,'Schematic');
 const cache=await readdir(path.join(directory,'cache')).catch(error=>error.code==='ENOENT'?[]:Promise.reject(error));assert.equal(cache.length,0,'No public API cache is populated by demo load');
});
