import {readFile} from 'node:fs/promises';
import {interactionPhaseWindow} from './interaction-phase-window.js';
const file=process.argv[2];if(!file)throw Error('Pass Playwright timeline diagnostic JSON report');
const extra=process.argv.slice(3),kind=extra.length?extra[0]==='--kind'&&extra.length===2?extra[1]:null:'keyboard-substitution';
if(!['keyboard-substitution','dock-toggle'].includes(kind))throw Error('Optional --kind must be keyboard-substitution or dock-toggle');
const attachments=[];function walk(v){if(!v||typeof v!=='object')return;if(v.attachments)attachments.push(...v.attachments);for(const[k,x]of Object.entries(v))if(k!=='attachments')if(Array.isArray(x))x.forEach(walk);else if(x&&typeof x==='object')walk(x);}
walk(JSON.parse(await readFile(file,'utf8')));
const parse=name=>{const a=attachments.find(a=>a.name===name);if(!a?.body)throw Error(`Missing inline attachment ${name}`);return JSON.parse(Buffer.from(a.body,'base64'));};
const trace=parse('browser-timeline-trace').traceEvents,report=parse('event-timing-observations'),meta=parse('browser-timeline-capture-metadata');
const commitAttachment=attachments.find(a=>a.name==='component-commit-observations');
const commits=commitAttachment?.body?JSON.parse(Buffer.from(commitAttachment.body,'base64')):null;
const phaseAttachment=attachments.find(a=>a.name==='input-phase-observations');
const phase=phaseAttachment?.body?JSON.parse(Buffer.from(phaseAttachment.body,'base64')):null;
const marks=trace.filter(e=>e.name.startsWith('biolens-operation:'));
const offsets=marks.map(e=>e.ts/1000-e.args?.data?.startTime).filter(Number.isFinite).sort((a,b)=>a-b),offset=offsets[Math.floor(offsets.length/2)];
const startMark=marks[0],main=trace.filter(e=>e.pid===startMark.pid&&e.tid===startMark.tid);
function union(intervals){intervals.sort((a,b)=>a[0]-b[0]);let total=0,end=-Infinity;for(const[a,b]of intervals){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}return total;}
const operations=report.operations.filter(op=>op.kind===kind).map(op=>{
  const entry=op.entries[0];if(!entry)return {id:op.id,status:op.status};
  const et=main.find(e=>e.name==='EventTiming'&&e.ph==='b'&&e.args?.data?.interactionId===entry.interactionId&&e.args.data.type===(kind==='dock-toggle'?'click':'keydown'));
  // Chrome reuses async IDs after completion: pair only the next matching end.
  const end=et&&trace.filter(e=>e.name==='EventTiming'&&e.ph==='e'&&e.id===et.id&&e.pid===et.pid&&e.ts>=et.ts).sort((a,b)=>a.ts-b.ts)[0];
  if(et&&end&&Math.abs((end.ts-et.ts)/1000-et.args.data.duration)>.01)throw Error(`Ambiguous EventTiming pair for ${op.id}`);
  const begin=entry.startTime+offset,finish=end?end.ts/1000:begin+entry.duration;
  const intervals=main.filter(e=>e.ph==='X'&&e.ts/1000<finish&&(e.ts+e.dur)/1000>begin);
  const totals=new Map();for(const e of intervals){const name=e.name==='EventDispatch'?`${e.name}:${e.args?.data?.type}`:e.name;const list=totals.get(name)||[];list.push([Math.max(begin,e.ts/1000),Math.min(finish,(e.ts+e.dur)/1000)]);totals.set(name,list);}
  return {id:op.id,interactionId:entry.interactionId,eventTimingMs:entry.duration,
    phaseWindow:phase?.runtime?.records?interactionPhaseWindow(phase.runtime.records,entry.startTime,finish-offset):null,
    commits:commits?.records.filter(record=>record.operationId===op.id).map(record=>({component:record.component,instance:record.instance,afterNativeEventMs:record.time-entry.startTime,beforeRenderingUpdate:record.time+offset<=finish}))??null,
    triggers:commits?.triggers?.filter(record=>record.operationId===op.id).map(record=>({label:record.label,afterNativeEventMs:record.time-entry.startTime,beforeRenderingUpdate:record.time+offset<=finish}))??null,
    traceEventTiming:et?.args?.data,traceSpanMs:end?(end.ts-et.ts)/1000:null,
    commitAfterProcessingMs:et?et.args.data.commitFinishTime-et.args.data.processingEnd:null,
    mainThreadIntervalUnionMs:union(intervals.map(e=>[Math.max(begin,e.ts/1000),Math.min(finish,(e.ts+e.dur)/1000)])),
    categories:[...totals].map(([name,list])=>({name,unionMs:union(list),count:list.length})).sort((a,b)=>b.unionMs-a.unionMs),
    tasks:intervals.filter(e=>['EventDispatch','FunctionCall','FireAnimationFrame','Layout','UpdateLayoutTree','Paint'].includes(e.name)).map(e=>({name:e.name,type:e.args?.data?.type,startAfterEventMs:e.ts/1000-begin,durationMs:e.dur/1000,threadCpuMs:Number.isFinite(e.tdur)?e.tdur/1000:null,function:e.args?.data?.functionName,url:e.args?.data?.url,line:e.args?.data?.lineNumber,column:e.args?.data?.columnNumber})).filter(e=>e.durationMs>=2).sort((a,b)=>b.durationMs-a.durationMs).slice(0,12)};
});
console.log(JSON.stringify({file,kind,meta,phaseCompleteness:phase?{attributionComplete:phase.attributionComplete,runtimeDropped:phase.runtime?.dropped,errors:phase.errors}:null,clock:{marks:offsets.length,medianOffsetMs:offset,minOffsetMs:offsets[0],maxOffsetMs:offsets.at(-1),mainPid:startMark.pid,mainTid:startMark.tid},operations,limitations:'Instrumented diagnostic only. Missing capped phase records are unknown, not zero work. Category unions overlap one another and must not be summed. Main-thread X intervals omit unrecorded work and are not CPU samples. Trace end/commit are browser timing, not photons; EventTiming duration is quantized.'},null,2));
