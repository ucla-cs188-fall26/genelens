import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

// Observation only. Preserve demonstration-routes.test.js's actual child argv
// and 100x50ms readiness loop; no app/test deadline, retry or lineage changes.
// Output contains allowlisted phases and monotonic times, never child log text,
// response bodies, ephemeral addresses, paths or workspace/account information.
async function observe(){
 const output=process.argv[2];if(!output||!path.isAbsolute(output))throw Error('observer configuration');
 if(process.env.NODE_OPTIONS?.trim())throw Error('observer inherited options');
 const {STARTUP_PHASES}=await import(pathToFileURL(path.resolve('server/startup-diagnostic.js')).href),allowed=new Set(STARTUP_PHASES),phases=[];
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-demo-route-diag-'));
 const resolved=path.resolve(directory),temporary=path.resolve(os.tmpdir());
 if(path.dirname(resolved)!==temporary||!path.basename(resolved).startsWith('biolens-demo-route-diag-'))throw Error('observer temporary scope');
 let child,base=null,stdout='',stderr='',firstOut=false,firstErr=false,firstHealth=false,ready=false;
 const began=performance.now(),mark=(stage,childUptimeMs)=>phases.push({stage,parentMs:performance.now()-began,...(childUptimeMs===undefined?{}:{childUptimeMs})});
 try{
  mark('parent-spawn');
  child=spawn(process.execPath,['server/index.js'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',BIOLENS_DATA:directory,BIOLENS_SERVER_STARTUP_DIAGNOSTIC:'1',BIOLENS_SERVER_SOCKET_DIAGNOSTIC:'0',BIOLENS_CLASSIFIER_STAGE_DIAGNOSTIC:'0',BIOLENS_CLASSIFIER_IMPORT_DIAGNOSTIC:'0',NODE_OPTIONS:'--import='+pathToFileURL(path.resolve('server/startup-diagnostic-preload.js')).href},stdio:'pipe'});
  child.once('spawn',()=>mark('parent-process-start'));child.once('error',()=>mark('parent-child-error'));child.once('exit',()=>mark('parent-child-exit'));
  child.stdout.on('data',chunk=>{if(!firstOut){firstOut=true;mark('parent-first-stdout');}stdout=(stdout+chunk).slice(-8192);const match=stdout.match(/BioLens server listening on http:\/\/127\.0\.0\.1:(\d+)/);if(match)base=`http://127.0.0.1:${match[1]}/api`;});
  child.stderr.on('data',chunk=>{
   if(!firstErr){firstErr=true;mark('parent-first-stderr');}stderr=(stderr+chunk).slice(-8192);let newline;
   while((newline=stderr.indexOf('\n'))>=0){const line=stderr.slice(0,newline).trim();stderr=stderr.slice(newline+1);if(!line.startsWith('BIOLENS_SERVER_STARTUP '))continue;
    try{const value=JSON.parse(line.slice('BIOLENS_SERVER_STARTUP '.length));if(allowed.has(value.stage)&&Number.isFinite(value.uptimeMs)&&value.uptimeMs>=0)mark(value.stage,value.uptimeMs);}catch{}
   }
  });
  for(let n=0;n<100;n++){try{if(base){if(!firstHealth){firstHealth=true;mark('parent-health-first-attempt');}ready=(await fetch(base+'/health')).ok;}}catch{}if(ready)break;await new Promise(resolve=>setTimeout(resolve,50));}
  mark(ready?'parent-health-ready':'parent-health-cutoff');
 }finally{
  if(child&&child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}
  await rm(resolved,{recursive:true,force:true});
 }
 const result={observationOnly:true,phases};await mkdir(path.dirname(output),{recursive:true});await writeFile(output,JSON.stringify(result,null,2)+'\n',{encoding:'utf8',flag:'wx'});process.stdout.write(JSON.stringify(result)+'\n');
}
observe().catch(()=>{process.stderr.write('{"observationOnly":true,"observerFailed":true}\n');process.exitCode=1;});
