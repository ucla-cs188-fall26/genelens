import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {parse} from '@babel/parser';
import {createReferenceSequenceStore} from '../shared/reference-sequence-store.js';
import {createTranscriptReadScope} from '../shared/transcript-read-scope.js';
import {transcriptSelectionKey} from '../shared/transcript-selection.js';
import {transcriptReferenceIntervals} from '../shared/transcript-reference.js';
import {runAutomaticAnalysis,automaticSource} from '../shared/automatic-analysis.js';
import {useTranscriptToolDependency} from '../src/use-transcript-tool-dependency.js';
import {useWorkspaceFieldReceipt} from '../src/use-workspace-field.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createEvidenceDependencySource,EVIDENCE_DEPENDENCY_SOURCE as sourceBrand} from '../shared/evidence-selected-source.js';
import {evidenceDependencyCanonicalKey} from '../shared/evidence-dependency-source-receipt.js';
const text=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),ast=parse(text,{sourceType:'module',plugins:['jsx']}),require=createRequire(import.meta.url);
const shared=ast.program.body.filter(node=>node.type==='ImportDeclaration'&&node.source.value.startsWith('../shared/')).map(node=>text.slice(node.start,node.end).replace(node.source.extra.raw,JSON.stringify(new URL(node.source.value,new URL('../src/AutomaticAnalysis.jsx',import.meta.url)).href))).join('\n');
const start=text.indexOf('export function useAutomaticAnalysis('),end=text.indexOf('export default function AutomaticAnalysis(');assert.ok(end>start&&start>=0);
const moduleText=`import {useCallback,useMemo,useState,useRef,useEffect,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};\nimport {useNavigationLayerProducer} from ${JSON.stringify(new URL('../src/use-navigation-layer-producer.js',import.meta.url).href)};\n${shared}\nconst EMPTY_MODELS=[],EMPTY_SEGMENTS=[];\n${text.slice(start,end).replace("new URL('./automatic-analysis.worker.js',import.meta.url)","'controlled-worker'")}`;
const {useAutomaticAnalysis}=await import('data:text/javascript;base64,'+Buffer.from(moduleText).toString('base64'));
const source={provider:'UCSC',assembly:'hg38',hubUrl:null,version:null},state={genome:'hg38',chrom:'chr1',start:20,sequence:'N'.repeat(20),reference:'N'.repeat(20)},models=[{id:'chosen',genome:'hg38',chrom:'chr1',strand:'+',exons:[{start:0,end:30},{start:40,end:60}],cdsStart:0,cdsEnd:70},{id:'other',genome:'hg38',chrom:'chr1',strand:'-',exons:[{start:10,end:25},{start:40,end:70}],cdsStart:0,cdsEnd:70}];
async function fixture(run,{versions=false,plain=false,project=false,pendingAccess=false,unknown=false,held=false,selectedFailure=false,heldWorker=false,local=false,custom=false,toolGuard=false,paired=false}={}){
 const previous={worker:globalThis.Worker,fetch:globalThis.fetch,act:globalThis.IS_REACT_ACT_ENVIRONMENT},requests=[],workers=[],stores=[],leases=[],bypasses=[];let root,live=true;const token={};
 const waiting=[];
 const store=createReferenceSequenceStore({actorId:'actor',sessionToken:{},isCurrent:()=>live,request:async query=>{if(held)await new Promise(resolve=>waiting.push(resolve));return {genome:'hg38',chrom:'chr1',start:query.start,end:query.end,sequence:'N'.repeat(query.end-query.start),source:'UCSC',sourceVersion:unknown?null:versions&&query.start>=40?'v2':'v1'};}});stores.push(store);
 const acquireReference=input=>{requests.push(input);const lease=store.acquire({...input,source,chrom:'chr1'});leases.push(lease);return plain?{...lease,coverage:()=>({...lease.coverage()})}:lease;};
 // Explicit OFF fixture policy strips contextual metadata only. Scientific
 // fields retain actual private coverage authority while this adapter observes
 // the hook demand API; this is not D1 governor-composition evidence.
 const observedAcquire=input=>{const {dependency,...scientific}=input;const lease=acquireReference(scientific);requests[requests.length-1]=input;return selectedFailure&&dependency?{...lease,ready:lease.ready.then(value=>({...value,dependencyState:{status:'failed',reason:'Selected transcript dependency delivery failed.'}}))}:lease;};
 let props={state,owner:'work',taskOwner:{},actorId:'actor',domain:'reference',isSourceCurrent:()=>live,acquireReference:observedAcquire,transcripts:models,preferredTranscript:transcriptSelectionKey(models[0]),referenceDependency:{actorId:'actor',source,token,isCurrent:()=>live},settings:{motifs:false,primers:true,primerTemplate:'transcript',layers:{}}};
 if(project){const working=automaticSource({state,browsingReference:false,owner:'work',actorId:'actor'});props={...props,state:working.state,domain:working.domain,isSourceCurrent:working.isCurrent,acquireReference:working.acquireReference,referenceAccess:pendingAccess?null:{actorId:'actor',source,chrom:'chr1',acquire:observedAcquire,isCurrent:()=>live}};globalThis.fetch=async url=>{bypasses.push(url);throw Error('Controlled direct fetch bypass refused');};}
 if(local)props={...props,state:{...state,genome:custom?'custom':'hg38',start:0,sequence:'ATGAAATAA',reference:'ATGAAATAA'},transcripts:[],preferredTranscript:'',referenceDependency:null,settings:{motifs:false,orfs:true,orfMinLength:3}};
 const workerResponses=[];let holdWorkerResponses=heldWorker;
 globalThis.Worker=class{sent=[];constructor(){workers.push(this);}postMessage(message){if(message.type==='cancel'){queueMicrotask(()=>this.onmessage?.({data:{type:'cancelled',id:message.id,key:message.key}}));return;}this.sent.push(message);const respond=()=>{if(!this.terminated)this.onmessage?.({data:{id:message.id,key:message.key,result:runAutomaticAnalysis(message.input)}});};if(holdWorkerResponses)workerResponses.push(respond);else queueMicrotask(respond);}terminate(){this.terminated=true;}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let current,renders=0;
 let toolSourceLive=true;const selectionIntent=createSelectionIntent(),toolIntent={id:'genes',assembly:'hg38',source:'UCSC',sourceTrack:'genes',kind:'genes'},toolTrack={...toolIntent,features:models,[sourceBrand]:createEvidenceDependencySource({intent:toolIntent,assembly:'hg38',workspaceId:'work',actorId:'actor',sessionToken:{},ledger:{owns:()=>toolSourceLive},isCurrent:()=>toolSourceLive,readScope:{workspaceId:'work',isCurrent:()=>toolSourceLive},sourceOwner:{isCurrent:()=>toolSourceLive}})},toolCandidate={track:toolTrack,model:models[0],modelKey:transcriptSelectionKey(models[0]),sourceKey:evidenceDependencyCanonicalKey(toolTrack,'hg38','work')},toolReferenceOwner={actorId:'actor',source},toolRemoteCurrent=()=>live;
 const readAccess={actorId:'actor',source,chrom:'chr1',acquire:observedAcquire,isCurrent:()=>live};let scienceGeneration=0;const scienceCap=()=>{const generation=scienceGeneration;return {...readAccess,isCurrent:()=>live&&scienceGeneration===generation};};let scientificAccess=scienceCap();const requiredReadScope=createTranscriptReadScope({models,sources:[{track:toolTrack,models}],workspaceId:'work',fallback:scientificAccess});
 function Harness(){renders++;let actual=paired?{...props,referenceAccess:scientificAccess,referenceReadAccess:readAccess,referenceReadScope:requiredReadScope}:props;if(toolGuard){const preferredReceipt=useWorkspaceFieldReceipt('work','preferred-transcript','input','');const referenceDependency=useTranscriptToolDependency({referenceOwner:toolReferenceOwner,remoteCurrent:toolRemoteCurrent,workspaceId:'work',actorId:'actor',preferredReceipt,selectionIntent,selected:models[0],candidate:toolCandidate});actual={...actual,referenceDependency};}current=useAutomaticAnalysis(actual);return null;}
 const render=async patch=>{props={...props,...patch};await act(async()=>{root.render(React.createElement(Harness));for(let i=0;i<120;i++)await Promise.resolve();});};
 const completeReads=async()=>{for(let index=0;index<10;index++)await act(async()=>{for(const resolve of waiting.splice(0))resolve();for(let i=0;i<120;i++)await Promise.resolve();});};
 try{if(toolGuard)activateWorkspaceFieldActor('actor');const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render({});await run({requests,workers,bypasses,render,completeReads,changeScience:()=>{scienceGeneration++;scientificAccess=scienceCap();},get scientificAccess(){return scientificAccess;},readAccess,holdWorkers:()=>{holdWorkerResponses=true;},completeWorkers:async()=>act(async()=>{for(const respond of workerResponses.splice(0))respond();for(let i=0;i<120;i++)await Promise.resolve();}),get current(){return current;},get renders(){return renders;},retire:()=>{live=false;},retireToolSource:()=>{toolSourceLive=false;},token});}
 finally{if(root)await act(async()=>root.unmount());if(toolGuard)activateWorkspaceFieldActor(null);for(const lease of leases)lease.release();for(const store of stores)store.dispose();globalThis.Worker=previous.worker;globalThis.fetch=previous.fetch;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}
}
test('actual AA hook marks only exact chosen partitions contextual and preserves original all-model scientific interval bytes',()=>fixture(async f=>{
 assert.ok(f.requests.some(row=>row.dependency?.context==='transcript-tool'),'actual hook creates selected contextual demand');assert.ok(f.requests.filter(row=>row.dependency).every(row=>row.dependency.token===f.token&&row.end<=60));assert.ok(f.requests.some(row=>!row.dependency&&row.start===60&&row.end===70));const expected=transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)}));assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,expected);
}));
test('actual AA hook never dispatches completion assembled from conflicting known versions or unbranded lease coverage',async()=>{
 for(const options of [{versions:true},{plain:true}])await fixture(async f=>{const sent=f.workers.flatMap(worker=>worker.sent);assert.ok(sent.length);assert.equal(sent.some(task=>task.input.state.analysisReferenceSegments.length>0),false,'no scientifically completed task adopts unqualified partition');},options);
});

test('actual project automaticSource completion uses explicit owned reference access without direct-fetch bypass',()=>fixture(async f=>{
 assert.equal(f.bypasses.length,0,'working/project DNA must not bypass its explicitly supplied governed reference store');assert.ok(f.requests.length>0);assert.ok(f.requests.some(row=>row.dependency?.context==='transcript-tool'));const expected=transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)}));assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,expected);
},{project:true}));

test('explicit pending owned reference access refuses project completion without legacy network fallback',()=>fixture(async f=>{
 assert.equal(f.bypasses.length,0);assert.equal(f.requests.length,0);assert.equal(f.workers.flatMap(worker=>worker.sent).some(task=>task.input.state.analysisReferenceSegments.length>0),false);
},{project:true,pendingAccess:true}));

test('unknown actual branded flank versions remain visibly unverified while original ordered five-field worker segments stay complete',()=>fixture(async f=>{
 assert.equal(f.current.referenceCompletion.status,'ready');assert.equal(f.current.referenceCompletion.versionStatus,'unverified');assert.equal(f.current.referenceCompletion.sourceVersion,null);
 const last=f.workers.flatMap(worker=>worker.sent).at(-1);assert.equal(last.input.coverage.referenceCompletion.versionStatus,'unverified');assert.equal(last.input.coverage.referenceCompletion.sourceVersion,null);assert.match(last.input.coverage.referenceCompletion.limitation,/no provider snapshot guarantee/);
 const segments=last.input.state.analysisReferenceSegments;
 assert.deepEqual(segments,transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)})));assert.ok(segments.every(row=>Object.keys(row).sort().join(',')==='chrom,end,genome,sequence,start'));
},{unknown:true}));

test('selection A B A while real ordinary reads are held retires only selected demand and preserves all-model science',()=>fixture(async f=>{
 const ordinary=f.requests.filter(row=>!row.dependency),old=f.requests.find(row=>row.dependency);assert.ok(ordinary.length>0);assert.ok(old);
 await f.render({preferredTranscript:transcriptSelectionKey(models[1])});assert.equal(old.signal.aborted,true);assert.ok(ordinary.every(row=>!row.signal.aborted));
 const b=f.requests.filter(row=>row.dependency).at(-1);assert.notEqual(b,old);
 await f.render({preferredTranscript:transcriptSelectionKey(models[0])});assert.equal(b.signal.aborted,true);assert.ok(ordinary.every(row=>!row.signal.aborted));const replacement=f.requests.filter(row=>row.dependency).at(-1);assert.notEqual(replacement,old);
 await f.completeReads();assert.equal(f.current.referenceCompletion.status,'ready');assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)})));
},{held:true}));

test('finite selected-delivery failure outcome remains visible independently from real complete ordinary coverage',()=>fixture(async f=>{
 assert.equal(f.current.referenceDependencyState.status,'failed');assert.match(f.current.referenceDependencyState.reason,/ordinary reference completion remains available/);assert.equal(f.current.referenceCompletion.status,'ready');assert.ok(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments.length>0);
},{selectedFailure:true}));

test('retired actual source cannot complete held real reference reads into a scientific worker',()=>fixture(async f=>{
 assert.ok(f.requests.length>0);f.retire();await f.completeReads();await f.render({});assert.equal(f.workers.flatMap(worker=>worker.sent).some(task=>task.input.state.analysisReferenceSegments.length>0),false);assert.equal(f.current.result,null);assert.equal(f.current.status,'unavailable');
},{held:true}));

test('captured held real worker response cannot publish after reference owner retires before React replacement',()=>fixture(async f=>{
 assert.equal(f.current.referenceCompletion.status,'ready');assert.ok(f.workers.flatMap(worker=>worker.sent).some(task=>task.input.state.analysisReferenceSegments.length>0));const renders=f.renders;
 f.retire();await f.completeWorkers();assert.equal(f.renders,renders,'retired worker publication must not schedule React state');assert.equal(f.current.result,null);await f.render({});assert.equal(f.current.status,'unavailable');assert.equal(f.current.result,null);
},{heldWorker:true}));

for(const custom of [true,false])test('explicit null remote capability preserves real local '+(custom?'custom':'reference-assembly')+' project ORF analysis without flank IO',()=>fixture(async f=>{
 assert.equal(f.bypasses.length,0);assert.equal(f.requests.length,0);assert.ok(f.workers.flatMap(worker=>worker.sent).length>0,'local sequence science remains runnable independently from remote resource availability');assert.equal(f.current.status,'ready');assert.ok(f.current.result?.orfs);assert.equal(f.current.result.source.domain,'project');
},{project:true,pendingAccess:true,local:true,custom}));

test('already published dependent project result hides when remote authority retires while local project remains valid',()=>fixture(async f=>{
 const before=f.current.result;assert.ok(before);assert.equal(f.current.referenceCompletion.status,'ready');assert.ok(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments.length>0);
 f.holdWorkers();f.retire();await f.render({});assert.equal(f.current.result,null,'retired qualified dependent result cannot survive through baseline binding');const replacement=f.workers.flatMap(worker=>worker.sent).at(-1);assert.equal(replacement.input.state.analysisReferenceSegments.length,0,'valid local project still dispatches independently');assert.equal(replacement.input.coverage.referenceCompletion.status,'unavailable');assert.equal(replacement.input.coverage.referenceCompletion.sourceVersion,null);await f.completeWorkers();assert.ok(f.current.result);assert.notEqual(f.current.result,before);
},{project:true}));

test('already published local-only project result survives remote-only retirement without replacement science',()=>fixture(async f=>{
 const before=f.current.result,count=f.workers.flatMap(worker=>worker.sent).length;assert.ok(before?.orfs);f.retire();await f.render({});assert.equal(f.current.result,before);assert.equal(f.current.status,'ready');assert.equal(f.workers.flatMap(worker=>worker.sent).length,count);
},{project:true,local:true}));

test('denied selected capability admits no lease or loading state while held ordinary all-model completion survives',()=>fixture(async f=>{
 const ordinary=f.requests.filter(row=>!row.dependency),selected=f.requests.filter(row=>row.dependency);assert.ok(ordinary.length);assert.ok(selected.length);const before=f.requests.length;
 await f.render({referenceDependency:{actorId:'actor',source,token:{},isCurrent:()=>false}});
 assert.equal(f.requests.length,before,'denied capability must not start another selected acquisition');assert.ok(ordinary.every(row=>!row.signal.aborted),'ordinary completion remains independently owned');assert.ok(selected.every(row=>row.signal.aborted));assert.equal(f.current.referenceDependencyState,null,'no selected loading/ready/failure outcome may be fabricated without admission');
 await f.completeReads();assert.equal(f.current.referenceCompletion.status,'ready');const expected=transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)}));assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,expected);
},{held:true}));

test('retired unchanged selected capability does not keep a previously published loading outcome',()=>fixture(async f=>{
 let admitted=true;const capability={actorId:'actor',source,token:{},isCurrent:()=>admitted};await f.render({referenceDependency:capability});assert.equal(f.current.referenceDependencyState.status,'loading');const selected=f.requests.filter(row=>row.dependency).at(-1),ordinary=f.requests.filter(row=>!row.dependency),before=f.requests.length;admitted=false;await f.render({});assert.equal(f.current.referenceDependencyState,null,'retired capability must not present its old selected outcome as current');assert.equal(selected.signal.aborted,true,'retired selected effect releases immediately on commit');assert.equal(f.requests.length,before);assert.ok(ordinary.every(row=>!row.signal.aborted));
},{held:true}));



test('actual registered unchanged candidate source retirement releases selected AA demand while ordinary held completion survives',()=>fixture(async f=>{const ordinary=f.requests.filter(row=>!row.dependency),selected=f.requests.filter(row=>row.dependency).at(-1),before=f.requests.length;assert.ok(selected);assert.equal(f.current.referenceDependencyState.status,'loading');f.retireToolSource();assert.equal(selected.dependency.isCurrent(),false,'real child source guard refuses before React');await f.render({});assert.equal(selected.signal.aborted,true);assert.equal(f.current.referenceDependencyState,null);assert.equal(f.requests.length,before);assert.ok(ordinary.every(row=>!row.signal.aborted));await f.completeReads();assert.equal(f.current.referenceCompletion.status,'ready');assert.deepEqual(f.workers.flatMap(worker=>worker.sent).at(-1).input.state.analysisReferenceSegments,transcriptReferenceIntervals(models,state,{fullExons:true}).intervals.map(row=>({genome:'hg38',chrom:'chr1',...row,sequence:'N'.repeat(row.end-row.start)})));},{held:true,toolGuard:true}));


test('paired actual AA retains ordinary and selected physical demand while full scientific epoch changes',()=>fixture(async f=>{
 const requests=[...f.requests],science=f.scientificAccess;assert.ok(requests.some(row=>row.dependency));f.changeScience();assert.equal(science.isCurrent(),false);assert.equal(f.readAccess.isCurrent(),true);await f.render({});assert.equal(f.requests.length,requests.length);assert.ok(requests.every(row=>!row.signal.aborted));await f.completeReads();assert.ok(f.workers.flatMap(worker=>worker.sent).some(task=>task.input.state.analysisReferenceSegments.length));
},{paired:true,held:true}));

test('paired actual AA requalifies identical bytes with a fresh worker generation and hides old published dependent result',()=>fixture(async f=>{
 assert.ok(f.current.result);const requests=f.requests.length,sent=f.workers.flatMap(worker=>worker.sent),completed=sent.at(-1);assert.ok(completed.input.state.analysisReferenceSegments.length);f.holdWorkers();f.changeScience();await f.render({});assert.equal(f.requests.length,requests);assert.equal(f.current.result,null,'old full-scope dependent result cannot bind under new full scope');const replacement=f.workers.flatMap(worker=>worker.sent).at(-1);assert.notEqual(replacement.id,completed.id);assert.equal(replacement.key,completed.key);await f.completeWorkers();assert.ok(f.current.result);
},{paired:true}));
