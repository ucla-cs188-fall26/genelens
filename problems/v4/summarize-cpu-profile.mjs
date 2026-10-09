import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
// Usage: node problems/v4/summarize-cpu-profile.mjs profile.json [topCount]
// Also accepts a Playwright JSON report containing CPU-profile attachments.
const file=process.argv[2];if(!file)throw Error('Provide a raw CDP CPU profile or Playwright JSON report path.');
const limit=Number(process.argv[3]||30);if(!Number.isInteger(limit)||limit<1||limit>500)throw Error('topCount must be 1–500.');
const root=JSON.parse(await readFile(file,'utf8')),profiles=[];
if(Array.isArray(root.nodes))profiles.push({name:file,profile:root});
else{
  const attachments=[];const walk=value=>{if(!value||typeof value!=='object')return;if(Array.isArray(value.attachments))attachments.push(...value.attachments.filter(item=>item.name?.startsWith('main-thread-cpu-profile')));for(const [key,child] of Object.entries(value))if(key!=='attachments')if(Array.isArray(child))child.forEach(walk);else if(child&&typeof child==='object')walk(child);};walk(root);
  for(const attachment of attachments){let data;if(attachment.body)data=Buffer.from(attachment.body,'base64').toString('utf8');else if(attachment.path){try{data=await readFile(attachment.path,'utf8');}catch{data=await readFile(resolve(dirname(file),attachment.path),'utf8');}}if(data)profiles.push({name:attachment.name,path:attachment.path,profile:JSON.parse(data)});}
}
if(!profiles.length)throw Error('No CPU profile found; enable BIOLENS_CPU_PROFILE=1 for the Chromium benchmark.');
for(const {name,path,profile} of profiles){
  const nodes=new Map(profile.nodes.map(node=>[node.id,node])),weights=new Map();let sampledUs=0,unknownSamples=0;
  for(let i=0;i<(profile.samples||[]).length;i++){const id=profile.samples[i],delta=profile.timeDeltas?.[i];if(!Number.isFinite(delta)||delta<0){unknownSamples++;continue;}sampledUs+=delta;weights.set(id,(weights.get(id)||0)+delta);}
  const frames=[...weights].map(([id,selfUs])=>{const frame=nodes.get(id)?.callFrame||{};return {nodeId:id,function:frame.functionName||'(anonymous)',url:frame.url||'',line:frame.lineNumber>=0?frame.lineNumber+1:null,column:frame.columnNumber>=0?frame.columnNumber+1:null,selfSampledMs:selfUs/1000,percentSampledTime:sampledUs?100*selfUs/sampledUs:0};}).sort((a,b)=>b.selfSampledMs-a.selfSampledMs);
  console.log(JSON.stringify({name,path,samples:profile.samples?.length||0,unknownDeltaSamples:unknownSamples,profileDurationMs:(profile.endTime-profile.startTime)/1000,totalSampledMs:sampledUs/1000,topFrames:frames.slice(0,limit),limitations:'Sampling estimates, not deterministic function timings. Parent/inclusive time omitted; main-thread only. Idle/GC/browser frames remain visible. Profiling adds overhead; no performance-target or scientific-output certification. Line/column are one-based compiled-source locations unless source maps are separately resolved.'},null,2));
}
