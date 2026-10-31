import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {parse} from '@babel/parser';
// Offline diagnostic. No app imports, process/network calls or modified archive.
const limits={reportBytes:96*1024*1024,scripts:16,sourceBytes:16*1024*1024,astNodes:1000000,profileNodes:50000,samples:200000,operations:32};
const file=process.argv[2],modeArg=process.argv[3],coldMode=modeArg==='--cold';if(!file||modeArg!==undefined&&!coldMode||process.argv.length>4)throw Error('Usage: node problems/v5/analyze-navigation-cpu-source.mjs ABSOLUTE_REPORT_JSON [--cold]');
const profileAttachment=coldMode?'diagnostic-cold-boundary-cpu-profile':'diagnostic-warm-pan-cpu-profile';
const stat=await fs.stat(file);if(stat.size>limits.reportBytes)throw Error('Report exceeds offline diagnostic bound');
const report=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,'')),attachments=[];
function suites(value){for(const spec of value.specs??[])for(const test of spec.tests??[])for(const result of test.results??[])if(result.attachments?.some(a=>a.name===profileAttachment))attachments.push(result.attachments);for(const child of value.suites??[])suites(child);}
suites(report);if(attachments.length!==1)throw Error('Select a report with exactly one CPU diagnostic result');
const list=attachments[0];
async function bytes(name){const all=list.filter(a=>a.name===name);if(all.length!==1)throw Error('Missing/ambiguous attachment: '+name);const a=all[0];return a.body?Buffer.from(a.body,'base64'):fs.readFile(path.resolve(path.dirname(file),a.path));}
const json=async name=>JSON.parse((await bytes(name)).toString('utf8'));
const profile=await json(profileAttachment),clock=await json(coldMode?'diagnostic-cold-boundary-cpu-evidence':'diagnostic-cpu-clock-evidence'),observation=await json('actual-http-navigation-budget-observations'),sourceEvidence=coldMode?clock.sources:await json('diagnostic-cpu-loaded-source-evidence');
if(!sourceEvidence.complete||sourceEvidence.sources.length>limits.scripts)throw Error('Exact loaded sources incomplete');
if(profile.nodes.length>limits.profileNodes||profile.samples.length>limits.samples||profile.samples.length!==profile.timeDeltas.length)throw Error('Invalid/excessive CPU profile');
const nodes=new Map(profile.nodes.map(n=>[n.id,n])),parents=new Map();for(const n of profile.nodes)for(const id of n.children??[]){if(parents.has(id))throw Error('CPU node has multiple parents');parents.set(id,n.id);}
let at=profile.startTime;const samples=profile.samples.map((id,i)=>{const before=at,delta=profile.timeDeltas[i];if(!Number.isFinite(delta)||delta<0||!nodes.has(id))throw Error('Invalid CPU interval');at+=delta;return {id,start:before,end:at};});
const metric=(pair,name)=>{const rows=pair.metrics.filter(row=>row.name===name);if(rows.length!==1||!Number.isFinite(rows[0].value))throw Error('Missing actual clock metric');return rows[0].value;};
if(clock.pairs.length!==2||clock.markers.length!==2)throw Error('Both clock endpoints required');
const timeOrigins=clock.pairs.flatMap(pair=>[pair.before?.timeOrigin,pair.after?.timeOrigin]).concat(clock.markers.map(marker=>marker.timeOrigin));if(timeOrigins.some(value=>!Number.isFinite(value)||value!==timeOrigins[0]))throw Error('Browser performance time origin changed or is unavailable');
const nav=metric(clock.pairs[0],'NavigationStart')*1e6;
const clockChecks=clock.pairs.map(pair=>{if(metric(pair,'NavigationStart')*1e6!==nav)throw Error('Navigation clock changed');const mapped=(metric(pair,'Timestamp')*1e6-nav)/1000;if(mapped<pair.before.now||mapped>pair.after.now)throw Error('CDP pair outside actual browser bracket');return {phase:pair.phase,mapped,before:pair.before.now,after:pair.after.now};});
const markerChecks=clock.markers.map(marker=>{const ids=new Set(profile.nodes.filter(n=>n.callFrame.functionName===marker.functionName).map(n=>n.id)),values=samples.filter(row=>ids.has(row.id)).map(row=>(row.end-nav)/1000);if(!values.length)throw Error('CPU clock marker was not sampled');const min=Math.min(...values),max=Math.max(...values);if(min<marker.before||max>marker.after)throw Error('Sampled CPU marker outside actual browser bracket');return {phase:marker.phase,min,max,before:marker.before,after:marker.after,samples:values.length};});
let windows,requestedColdWindow=null;
if(coldMode){
 const before=clock.markers.filter(row=>row.phase==='before'),after=clock.markers.filter(row=>row.phase==='after');
 if(before.length!==1||after.length!==1||!Number.isFinite(before[0].after)||!Number.isFinite(after[0].before)||after[0].before<before[0].after)throw Error('Exact cold marker boundary unavailable');
 const cold=observation.cold,network=cold?.requiredReference?.winningWindows?.network,exact=cold?.stages?.['exact-bases'];
 const relativeValid=cold?.segments?.cache==='cold'&&cold?.stages?.intent===0&&cold?.requiredReference?.winningRecordingComplete===true&&Number.isFinite(network?.end)&&Number.isFinite(exact)&&exact>=network.end;
 requestedColdWindow={available:false,absolutePerformanceNow:null,sampledOverlapMs:null,relativeMs:relativeValid?{networkEnd:network.end,exactBases:exact,duration:exact-network.end}:null,reason:'Original navigation sample exports stages/physical winning windows relative to private entry.started, but does not export that actual intent performance.now anchor. Neither mouse dispatch nor profiler start is an exact substitute. No CPU attribution to network-end to exact-bases is inferred.'};
 windows=[{id:'broader-cold-boundary-between-clock-markers',start:before[0].after,end:after[0].before}];
}else{
 const ops=observation.inputObservation.operations;if(ops.length>limits.operations)throw Error('Operation bound exceeded');
 windows=ops.map(op=>{const keys=op.events.filter(e=>e.name==='keydown'&&e.trusted),matches=keys.length===1?observation.inputObservation.entries.filter(e=>e.name==='keydown'&&Math.abs(e.startTime-keys[0].at)<=1):[];if(matches.length!==1)throw Error('Exact trusted input window unavailable');return {id:op.id,start:matches[0].startTime,end:matches[0].startTime+matches[0].duration};});
}
for(let i=0;i<windows.length;i++)if(!Number.isFinite(windows[i].start)||!Number.isFinite(windows[i].end)||windows[i].end<windows[i].start||i&&windows[i].start<windows[i-1].end)throw Error('Invalid/overlapping trusted windows');
const functionTypes=new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod']);
const componentNames=new Set(['App','GenomeScene','Molecule','BasePairs','InlineSequenceEditor','AutomaticAnalysis']);
const sourceMaps=new Map();let totalBytes=0;
for(const source of sourceEvidence.sources){const buffer=await bytes(source.attachment);totalBytes+=buffer.length;if(totalBytes>limits.sourceBytes||buffer.length!==source.bytes||createHash('sha256').update(buffer).digest('hex')!==source.sha256)throw Error('Loaded source hash/size mismatch');const text=buffer.toString('utf8'),functions=[],helperNames=new Set(),labelCalls=[];let visited=0;
 const ast=parse(text,{sourceType:'unambiguous',errorRecovery:false});
 function visit(node,stack,parent){if(!node||typeof node!=='object'||typeof node.type!=='string')return;if(++visited>limits.astNodes)throw Error('AST processing bound exceeded');let next=stack;
  if(functionTypes.has(node.type)){const binding=node.id?.name??(parent?.type==='VariableDeclarator'&&parent.id?.type==='Identifier'?parent.id.name:null),record={start:node.start,end:node.end,name:binding,labels:[],loc:node.loc};functions.push(record);next=[...stack,record];}
  if(node.type==='ObjectExpression'&&next.length){const keys=new Set(node.properties.filter(p=>p.type==='ObjectProperty').map(p=>p.key?.name??p.key?.value));if(['host','collector','component','instance','operationId','start'].every(k=>keys.has(k))&&next.at(-1).name)helperNames.add(next.at(-1).name);}
  if(node.type==='CallExpression'&&node.callee?.type==='Identifier'&&node.arguments?.[1]?.type==='StringLiteral'&&componentNames.has(node.arguments[1].value)&&next.length)labelCalls.push({callee:node.callee.name,label:node.arguments[1].value,fn:next.at(-1)});
  for(const [key,value]of Object.entries(node)){if(['loc','start','end','extra','comments','tokens'].includes(key))continue;if(Array.isArray(value))for(const item of value)visit(item,next,node);else if(value&&typeof value==='object')visit(value,next,node);}
 }
 visit(ast,[],null);for(const call of labelCalls)if(helperNames.has(call.callee)&&!call.fn.labels.includes(call.label))call.fn.labels.push(call.label);
 const starts=[0];for(let i=0;i<text.length;i++)if(text[i]==='\n')starts.push(i+1);
 sourceMaps.set(source.scriptId,{...source,functions,starts,helpers:[...helperNames]});
}
function mapLoadedNode(node){const frame=node.callFrame,source=sourceMaps.get(frame.scriptId);if(!source||source.url!==frame.url)return {functionName:frame.functionName,scriptId:frame.scriptId,url:frame.url,component:null};if(frame.lineNumber<0||frame.columnNumber<0||frame.lineNumber>=source.starts.length)return {functionName:frame.functionName,scriptId:frame.scriptId,sha256:source.sha256,component:null};const offset=source.starts[frame.lineNumber]+frame.columnNumber,candidates=source.functions.filter(f=>f.start<=offset&&offset<f.end).sort((a,b)=>(a.end-a.start)-(b.end-b.start)),nearest=candidates[0],labeled=candidates.find(f=>f.labels.length===1);return {functionName:frame.functionName,scriptId:frame.scriptId,url:frame.url,sha256:source.sha256,line:frame.lineNumber+1,column:frame.columnNumber,astFunction:nearest?{name:nearest.name,start:nearest.start,end:nearest.end}:null,component:labeled?.labels[0]??null,labelEvidence:labeled?'same-script phase-helper call with literal label':null};}
const mappingCache=new Map();function mapped(node){if(!mappingCache.has(node.id))mappingCache.set(node.id,mapLoadedNode(node));return mappingCache.get(node.id);}
const self=new Map(),inclusive=new Map(),components=new Map();let observedMs=0;
for(const row of samples){const start=(row.start-nav)/1000,end=(row.end-nav)/1000,weight=windows.reduce((sum,w)=>sum+Math.max(0,Math.min(end,w.end)-Math.max(start,w.start)),0);if(!weight)continue;observedMs+=weight;self.set(row.id,(self.get(row.id)??0)+weight);let id=row.id;const seen=new Set(),labels=new Set();while(id!==undefined){if(seen.has(id))throw Error('Cyclic CPU parent graph');seen.add(id);inclusive.set(id,(inclusive.get(id)??0)+weight);const label=mapped(nodes.get(id)).component;if(label)labels.add(label);id=parents.get(id);}for(const label of labels)components.set(label,(components.get(label)??0)+weight);}
const ranking=map=>[...map].sort((a,b)=>b[1]-a[1]).slice(0,30).map(([id,ms])=>({ms,...mapped(nodes.get(id))}));
console.log(JSON.stringify({mode:coldMode?'cold':'warm',capturePartial:coldMode?clock.partial:null,requestedColdWindow,windowScope:coldMode?'BROADER captured boundary only: after before-marker through before after-marker; NOT the unanchored network-end to exact-bases subinterval':'Original trusted warm key event windows',limits,clockChecks,markerChecks,windows,observedWindowMs:observedMs,sourceProofs:[...sourceMaps.values()].map(s=>({scriptId:s.scriptId,url:s.url,sha256:s.sha256,phaseHelpers:s.helpers,labeledFunctions:s.functions.filter(f=>f.labels.length).map(f=>({name:f.name,labels:f.labels,start:f.start,end:f.end}))})),self:ranking(self),inclusive:ranking(inclusive),components:[...components].map(([component,inclusiveSampleMs])=>({component,inclusiveSampleMs})),qualification:'Offline sampled interval overlap only; samples may straddle transitions and include idle/program/unknown. Inclusive ancestor/component times overlap and MUST NOT be summed. Literal labels identify only instrumented components in the exact loaded script; all other functions remain unlabeled. Does not estimate another run or infer a production optimization.'},null,2));
