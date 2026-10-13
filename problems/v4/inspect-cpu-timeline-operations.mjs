import {readFile,writeFile} from 'node:fs/promises';
const file=process.argv[2];if(!file)throw Error('Pass the complete diagnostic report.');
const attachments=[];
function walk(value){if(!value||typeof value!=='object')return;attachments.push(...value.attachments||[]);for(const[key,child]of Object.entries(value))if(key!=='attachments'&&child&&typeof child==='object')Array.isArray(child)?child.forEach(walk):walk(child);}
walk(JSON.parse(await readFile(file,'utf8')));
function parse(name){const attachment=attachments.find(item=>item.name===name);if(!attachment?.body)throw Error('Missing inline attachment '+name);return JSON.parse(Buffer.from(attachment.body,'base64'));}
const meta=parse('browser-timeline-capture-metadata');if(!meta.complete||meta.truncated||meta.dataLossOccurred)throw Error('A complete loss-free timeline is required.');
const trace=parse('browser-timeline-trace').traceEvents,metric=parse('event-timing-observations');
const marks=trace.filter(event=>event.name.startsWith('biolens-operation:'));
const offsets=marks.map(event=>event.ts/1000-event.args?.data?.startTime).filter(Number.isFinite).sort((a,b)=>a-b);
if(!offsets.length)throw Error('No browser/trace clock marks.');
const offset=offsets[Math.floor(offsets.length/2)],mainPid=marks[0].pid,mainTid=marks[0].tid;
const threads=new Map();for(const event of trace)if(event.name==='thread_name')threads.set(`${event.pid}:${event.tid}`,event.args?.name);
const main=trace.filter(event=>event.pid===mainPid&&event.tid===mainTid),gpu=trace.filter(event=>threads.get(`${event.pid}:${event.tid}`)==='CrGpuMain'&&event.ph==='X');
function union(intervals){intervals.sort((a,b)=>a[0]-b[0]);let total=0,end=-Infinity;for(const[a,b]of intervals){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}return total;}
function describe(event,begin){return {name:event.name,type:event.args?.data?.type,startAfterEventMs:(event.ts-begin)/1000,durationMs:event.dur/1000,threadCpuMs:Number.isFinite(event.tdur)?event.tdur/1000:null,function:event.args?.data?.functionName,url:event.args?.data?.url,line:event.args?.data?.lineNumber,column:event.args?.data?.columnNumber,pid:event.pid,tid:event.tid};}
const firstAndSlowest=new Set();for(const layout of ['Studio','Immersive'])for(const kind of ['keyboard-substitution','dock-toggle']){const ops=metric.operations.filter(op=>op.layout===layout&&op.kind===kind);if(ops.length){firstAndSlowest.add(ops[0].id);firstAndSlowest.add([...ops].sort((a,b)=>b.duration-a.duration)[0].id);}}
const operations=metric.operations.map(operation=>{
 const entry=operation.entries?.[0];if(operation.entries?.length!==1)throw Error('Every operation needs one attributed native entry.');
 const timing=main.find(event=>event.name==='EventTiming'&&event.ph==='b'&&event.args?.data?.interactionId===entry.interactionId&&event.args.data.type===operation.eventName);
 const finish=timing&&trace.filter(event=>event.name==='EventTiming'&&event.ph==='e'&&event.pid===timing.pid&&event.id===timing.id&&event.ts>=timing.ts).sort((a,b)=>a.ts-b.ts)[0];
 if(!timing||!finish||Math.abs((finish.ts-timing.ts)/1000-timing.args.data.duration)>.01)throw Error('Missing or ambiguous native timing pair '+operation.id);
 const begin=(entry.startTime+offset)*1000,end=finish.ts,processingEnd=(entry.processingEnd+offset)*1000;
 const intervals=main.filter(event=>event.ph==='X'&&event.ts<end&&event.ts+event.dur>begin);
 const renderer=intervals.filter(event=>['EventDispatch','FunctionCall','FireAnimationFrame','Layout','UpdateLayoutTree','PrePaint','Paint','Layerize','Commit','HandlePostMessage'].includes(event.name)).map(event=>describe(event,begin));
 const gpuTasks=gpu.filter(event=>event.name==='GPUTask'&&event.ts<end&&event.ts+event.dur>begin).map(event=>describe(event,begin));
 return {id:operation.id,layout:operation.layout,kind:operation.kind,firstOrSlowest:firstAndSlowest.has(operation.id),quantizedDurationMs:operation.duration,exactTraceSpanMs:(finish.ts-timing.ts)/1000,nativeEntry:entry,traceNativeData:timing.args.data,mainThreadRecordedIntervalUnionMs:union(intervals.map(event=>[Math.max(begin,event.ts),Math.min(end,event.ts+event.dur)]))/1000,afterProcessingRecordedIntervalUnionMs:union(intervals.filter(event=>event.ts+event.dur>processingEnd).map(event=>[Math.max(processingEnd,event.ts),Math.min(end,event.ts+event.dur)]))/1000,renderer,gpuTasks};
});
const result={file,meta,clock:{marks:offsets.length,medianOffsetMs:offset,minOffsetMs:offsets[0],maxOffsetMs:offsets.at(-1),mainPid,mainTid},threads:[...threads].map(([key,name])=>({key,name})),operations,limitations:'Diagnostic only. Main-thread recorded interval unions are wall coverage, not CPU execution time. Nested event/function durations overlap and must not be summed. CrGpuMain tasks describe GPU-process thread work, not GPU hardware execution; wall-minus-threadCPU does not establish driver waits or preemption. Exact Chromium EventTiming endpoints are rendering-update observations, not measured photons. CPU profile clock uncertainty remains independent of User Timing trace offsets.'};
const outputIndex=process.argv.indexOf('--output');
if(outputIndex>=0){if(!process.argv[outputIndex+1])throw Error('Missing output path');await writeFile(process.argv[outputIndex+1],JSON.stringify(result,null,2));console.log(JSON.stringify({output:process.argv[outputIndex+1],operations:operations.length,clock:result.clock}));}
else console.log(JSON.stringify(result,null,2));
