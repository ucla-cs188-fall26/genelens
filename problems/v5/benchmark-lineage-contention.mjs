import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildLineageAsync} from '../../server/build-lineage-async.js';
const root=fileURLToPath(new URL('../../',import.meta.url)),script=fileURLToPath(new URL('./benchmark-lineage-readers.mjs',import.meta.url)),reference=await buildLineageAsync(root),groups=[];
function child(mechanism){return new Promise((resolve,reject)=>{
 const process=spawn(globalThis.process.execPath,[script,mechanism,reference.sourceTreeSha256],{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';
 const timer=setTimeout(()=>process.kill(),30000);timer.unref();process.stdout.on('data',chunk=>{output=(output+chunk).slice(-8192);});process.stderr.resume();
 process.once('error',()=>{clearTimeout(timer);reject(Error('Controlled source-reader process could not start.'));});
 process.once('close',code=>{clearTimeout(timer);if(code!==0)return reject(Error('Controlled source-reader process failed.'));try{const result=JSON.parse(output);if(result.results.length!==1||result.results[0].files!==reference.sourceFiles||result.results[0].matchesOriginalDigest!==true)throw Error();resolve(result.results[0]);}catch{reject(Error('Controlled source-reader identity check failed.'));}});
 });}
for(const mechanism of ['promises','callback','callback','promises']){
 const outcomes=await Promise.allSettled(Array.from({length:8},()=>child(mechanism)));if(outcomes.some(value=>value.status!=='fulfilled'))throw Error('Controlled source-reader group did not complete.');
 const results=outcomes.map(value=>value.value),times=results.map(value=>value.elapsedMs).sort((a,b)=>a-b);
 groups.push({mechanism,processes:8,minMs:times[0],medianMs:(times[3]+times[4])/2,maxMs:times[7],results});
}
console.log(JSON.stringify({observationOnly:true,scope:'controlled source-reader contention; not original full-suite workload or startup acceptance',perProcessActiveLimit:4,perProcessPendingLimit:8,groups}));
