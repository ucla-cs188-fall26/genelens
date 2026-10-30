import {performance} from 'node:perf_hooks';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {STARTUP_PHASES} from '../../server/startup-diagnostic.js';

// Test-only opt-in observation. Disabled construction reads no clock, options,
// environment or child emitter beyond the explicit enabled flag.
export function createStartupPhaseObservation(options={}){
 let fixture;try{if(options.enabled!==true)return null;fixture=options.fixtureId;if(!['demo','evidence'].includes(fixture))return null;}catch{return null;}
 let clock,write,preload;
 try{clock=options.readClock??(()=>performance.now());write=options.write;preload=pathToFileURL(path.resolve(options.cwd??process.cwd(),'server/startup-diagnostic-preload.js')).href;}catch{return null;}
 if(typeof clock!=='function'||typeof write!=='function')return null;
 const phases=[],seen=new Set(),allowed=new Set(STARTUP_PHASES);let origin=null,lastParent=-1,lastChild=-1,lastChildPhase=-1,buffer='',child=null,stdout=null,closed=false,complete=false;
 function mark(stage,childUptimeMs){
  if(closed||seen.has(stage)||origin===null)return false;
  try{const parentMs=clock()-origin;if(!Number.isFinite(parentMs)||parentMs<0||parentMs<lastParent)return false;phases.push({stage,parentMs,...(childUptimeMs===undefined?{}:{childUptimeMs})});seen.add(stage);lastParent=parentMs;return true;}catch{return false;}
 }
 const spawned=()=>mark('parent-process-start'),exited=()=>mark('parent-child-exit'),failed=()=>mark('parent-child-error'),output=()=>mark('parent-first-stdout');
 return Object.freeze({
  environment(original){return {...original,BIOLENS_SERVER_STARTUP_DIAGNOSTIC:'1',NODE_OPTIONS:(original.NODE_OPTIONS?original.NODE_OPTIONS+' ':'')+'--import='+preload};},
  spawn(){if(origin!==null||closed)return;try{origin=clock();if(!Number.isFinite(origin)){origin=null;return;}phases.push({stage:'parent-spawn',parentMs:0});seen.add('parent-spawn');lastParent=0;}catch{origin=null;}},
  attach(value){if(child||closed)return;child=value;child.once('spawn',spawned);child.once('exit',exited);child.once('error',failed);if(child.stdout?.on){stdout=child.stdout;stdout.on('data',output);}},
  stdout(){mark('parent-first-stdout');},
  stderr(chunk){
   if(closed)return;mark('parent-first-stderr');
   if(typeof chunk!=='string'&&!Buffer.isBuffer(chunk))return;
   const tail=typeof chunk==='string'?chunk.slice(-8192):chunk.subarray(Math.max(0,chunk.length-8192)).toString('utf8');buffer=(buffer+tail).slice(-8192);let newline;
   while((newline=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,newline).trim();buffer=buffer.slice(newline+1);if(!line.startsWith('BIOLENS_SERVER_STARTUP '))continue;
    try{const value=JSON.parse(line.slice('BIOLENS_SERVER_STARTUP '.length)),index=STARTUP_PHASES.indexOf(value.stage);if(!allowed.has(value.stage)||index<=lastChildPhase||!Number.isFinite(value.uptimeMs)||value.uptimeMs<0||value.uptimeMs<lastChild)continue;if(mark(value.stage,value.uptimeMs)){lastChild=value.uptimeMs;lastChildPhase=index;}}catch{}
   }
  },
  healthAttempt(){mark('parent-health-first-attempt');},
  readiness(ready){if(complete||closed)return;complete=true;mark(ready?'parent-health-ready':'parent-health-cutoff');},
  finish(){if(closed)return;closed=true;buffer='';if(child){child.removeListener('spawn',spawned);child.removeListener('exit',exited);child.removeListener('error',failed);child=null;}if(stdout){stdout.removeListener('data',output);stdout=null;}try{write(JSON.stringify({observationOnly:true,fixture,phases}));}catch{}},
 });
}
