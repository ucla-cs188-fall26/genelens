import test,{beforeEach,afterEach} from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {makeSketchPreparation,makeSketchSubmission,sketchPayloadDigest} from '../shared/sketch-preparation-draft.js';
import {MOTIF_BATCH_PANEL,motifBatchPlan,motifPreparation} from '../shared/motif-annotation-preparation.js';
const require=createRequire(import.meta.url);
let source=await readFile(new URL('../src/OriginalOperationRecovery.jsx',import.meta.url),'utf8');
source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`);
for(const relative of ['./use-workspace-field.js','./workspace-field-owner.js','./recovery-inventory-summary.js','./recovery-overview-context.js','../shared/sketch-preparation-draft.js','../shared/motif-annotation-preparation.js','../shared/original-operation-inventory.js'])source=source.replace(`from '${relative}'`,`from ${JSON.stringify(new URL(relative,new URL('../src/OriginalOperationRecovery.jsx',import.meta.url)).href)}`);
// Execute the actual new actor gate AND owned child; observe only their real
// View props, preserving these original inventory/action assertions.
source=source.replaceAll('<OriginalOperationRecoveryView','<ObservedRecoveryView');
source+='\nlet recoveryCapture=()=>{};export function setRecoveryCapture(fn){recoveryCapture=fn;}function ObservedRecoveryView(props){recoveryCapture(props);return null;}';
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const {default:Recovery,originalOperationInventory:inventory,OriginalOperationRecoveryView:View,setRecoveryCapture}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
let previousStorage;
beforeEach(()=>{previousStorage=globalThis.localStorage;if(previousStorage===undefined){const values=new Map();globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key),key:index=>[...values.keys()][index]??null,get length(){return values.size;}};}});
afterEach(()=>{setRecoveryCapture(()=>{});if(previousStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previousStorage;});
const identity={workspaceId:'original-recovery-w',userId:'original-recovery-u'},kind='inline-highlight',payload={start:1,end:3,label:'Retained',strand:'+',color:'#123456'};
function record(count=1){return [[kind,makeSketchPreparation(identity,kind,null,Array.from({length:count},(_,i)=>makeSketchSubmission(identity,kind,{operationId:'op'+i,draftId:'draft'+i,generation:0,payloadDigest:sketchPayloadDigest(payload)})))]];}
const event=()=>({id:'op0',type:'annotation',userId:identity.userId,payload});
const entry=()=>({key:'original-key',status:'queued',request:{id:'op0',...identity,type:'annotation',payload}});
function nodes(node){return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){return node==null||typeof node==='boolean'?'':typeof node!=='object'?String(node):[node.props?.children].flat(Infinity).map(text).join('');}

test('missing and duplicate evidence remain unknown; exactly one scoped matching proof resolves the reference',()=>{
 assert.equal(inventory(identity,record(),[],[]).unknown.length,1);
 assert.equal(inventory(identity,record(),[],[event()]).unknown.length,0);
 assert.equal(inventory(identity,record(),[entry()],[]).unknown.length,0);
 assert.equal(inventory(identity,record(),[],[event(),event()]).unknown.length,1);
 assert.equal(inventory(identity,record(),[entry(),entry()],[]).unknown.length,1);
 assert.equal(inventory(identity,record(),[],[{...event(),userId:'other'}]).unknown.length,1);
 assert.equal(inventory(identity,record(),[],[{...event(),payload:{kind:'locus-sketch'}}]).unknown.length,1);
 assert.equal(inventory(identity,record(),[{...entry(),request:{...entry().request,userId:'other'}}],[]).unknown.length,1);
});

test('history and journal ID indices scan once, and empty claims do not scan history',()=>{
 let eventReads=0,journalReads=0;
 const events=Array.from({length:1000},()=>({get id(){eventReads++;return 'unrelated';}}));
 const entries=Array.from({length:1000},()=>({status:'rejected',request:{...identity,get id(){journalReads++;return 'unrelated';}}}));
 assert.equal(inventory(identity,record(100),entries,events).unknown.length,100);
 assert.equal(eventReads,1000);assert.equal(journalReads,1000);
 inventory(identity,[],entries,events);assert.equal(eventReads,1000);assert.equal(journalReads,1000);
});

test('queued originals are view-only until explicit canonical callbacks; unknown references have no discard or retry action',()=>{
 const calls=[],unknown=inventory(identity,record(),[],[]).unknown;
 const view=View({queued:[entry()],unknown,storageStatus:{message:'Memory-only warning'},syncPaused:true,onResumeExisting:()=>calls.push('resume'),onRetryExisting:()=>calls.push('retry'),onExportEntry:value=>calls.push(value)});
 assert.deepEqual(calls,[]);assert.match(text(view),/Outcome unknown/);assert.match(text(view),/Memory-only warning/);
 const buttons=nodes(view).filter(n=>n.type==='button');assert.equal(buttons.length,3);
 assert.equal(buttons[0].props.disabled,false);assert.equal(buttons[1].props.disabled,true);
 buttons[0].props.onClick();buttons[2].props.onClick();assert.deepEqual(calls,['resume',entry()]);
 const unknownRow=nodes(view).find(n=>n.type==='article'&&text(n).includes('Outcome unknown'));assert.equal(nodes(unknownRow).filter(n=>n.type==='button').length,0);
 const reference=nodes(unknownRow).find(n=>n.type==='textarea');assert.equal(reference.props.readOnly,true);assert.equal(reference.props['aria-label'],'Original operation reference op0');assert.equal(reference.props.autoFocus,undefined);assert.equal(reference.props.onChange,undefined);assert.equal(reference.props.onClick,undefined);assert.deepEqual(JSON.parse(reference.props.value),{...identity,operationId:'op0',type:'annotation',payloadDigest:sketchPayloadDigest(payload)});
 for(const extra of [{readOnly:true},{recoveryRetryStatus:{status:'waiting'}},{recoveryRetryStatus:{status:'retrying'}}]){
  const guarded=View({queued:[entry()],unknown:[],storageStatus:{message:''},syncPaused:false,onResumeExisting(){},onRetryExisting(){},...extra});
  assert.ok(nodes(guarded).filter(n=>n.type==='button').slice(0,2).every(n=>n.props.disabled));
 }
});

test('actual canonical field subscription reveals missing original even with no journal inventory and sends nothing',async()=>{
 const actorScope=createVerifiedToolActor(identity.userId);
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let set,rendered,reads=0,sends=0,entries=[];
 setRecoveryCapture(props=>{rendered={props};});
 function Harness(){[,set]=useWorkspaceField(JSON.stringify([identity.userId,identity.workspaceId]),'sketch-preparation:inline-highlight','input',null);return React.createElement(Recovery,{identity,readLocalEntries:()=>{reads++;return entries;},onRetryExisting:()=>sends++});return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness)));assert.equal(rendered.props.unknown.length,0);assert.ok(reads>0);
  await act(async()=>set(record()[0][1]));assert.equal(rendered.props.unknown[0].operationId,'op0');assert.equal(sends,0);
  entries=[entry()];await act(async()=>root.render(React.createElement(Harness)));assert.equal(rendered.props.unknown.length,0);assert.equal(rendered.props.queued[0].request.id,'op0');assert.equal(sends,0);
 }finally{await act(async()=>{set?.(null);root.unmount();});actorScope.retire();globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

test('motif original inventory excludes prepared IDs and preserves exact batch run item references for issued unknown outcomes',()=>{
 const payloads=[{kind:'highlight',start:1,end:3,label:'Motif'}],plan=motifBatchPlan({id:'motif-run',inputHash:'a'.repeat(64)},'b'.repeat(64),payloads),record=motifPreparation(identity,[plan]);assert.equal(inventory(identity,[['motif-match-batch',record]],[],[]).unknown.length,0);plan.items[0].phase='submitted';const unknown=inventory(identity,[['motif-match-batch',record]],[],[]).unknown;assert.equal(unknown.length,1);assert.equal(unknown[0].batchId,plan.id);assert.equal(unknown[0].runId,plan.runId);const exact={id:plan.items[0].operationId,type:'annotation',userId:identity.userId,payload:payloads[0]};assert.equal(inventory(identity,[['motif-match-batch',record]],[],[exact]).unknown.length,0);assert.equal(inventory(identity,[['motif-match-batch',record]],[],[exact,exact]).unknown.length,1);
});

test('mounted zero-journal unknown motif field is copyable and never claims an empty original inventory',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const owner=JSON.stringify(['motif-unknown-user',crypto.randomUUID()]),[userId,workspaceId]=JSON.parse(owner);const actorScope=createVerifiedToolActor(userId);let set,rendered,sends=0;const canvas={width:20,height:20},root=createRoot(canvas);
 setRecoveryCapture(props=>{rendered={props};});
 function Harness(){[,set]=useWorkspaceField(owner,MOTIF_BATCH_PANEL,'input',null);return React.createElement(Recovery,{identity:{workspaceId,userId},readLocalEntries:()=>[],events:[],onRetryExisting:()=>sends++});return null;}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));await act(async()=>set({schema:'future',keep:'exact'}));const tree=View(rendered.props);assert.match(text(tree),/cannot be fully inventoried/);assert.doesNotMatch(text(tree),/No queued original requests/);const copy=nodes(tree).find(node=>node.type==='textarea'&&node.props['aria-label']==='Unrecognized motif annotation preparation');assert.equal(copy.props.readOnly,true);assert.deepEqual(JSON.parse(copy.props.value),{schema:'future',keep:'exact'});assert.equal(copy.props.autoFocus,undefined);assert.equal(sends,0);
 }finally{try{await act(async()=>{set?.(null);root.unmount();});}finally{actorScope.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}}
});

async function unknownFixture(callback){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let currentIdentity={workspaceId:crypto.randomUUID(),userId:crypto.randomUUID()},rendered,setters,entries=[],sends=0,readOnly=false;const canvas={width:20,height:20},root=createRoot(canvas);
 const actorScope=createVerifiedToolActor(currentIdentity.userId);
 const panels=[['numeric-points','sketch-preparation:numeric-points'],['viewport-note','sketch-preparation:viewport-note'],['inline-highlight','sketch-preparation:inline-highlight'],['motif-match-batch',MOTIF_BATCH_PANEL]];
 setRecoveryCapture(props=>{rendered={props};});
 function Harness(){const owner=JSON.stringify([currentIdentity.userId,currentIdentity.workspaceId]);setters=new Map();for(const [kind,panel] of panels){const [,set]=useWorkspaceField(owner,panel,'input',null);setters.set(kind,set);}return React.createElement(Recovery,{identity:currentIdentity,readLocalEntries:()=>entries,events:[],readOnly,syncPaused:true,onResumeExisting:()=>sends++,onRetryExisting:()=>sends++,onExportEntry:()=>sends++});return null;}
 const render=()=>{actorScope.activate(currentIdentity.userId);return act(async()=>root.render(React.createElement(Harness)));};
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await callback({render,get identity(){return currentIdentity;},set identity(value){currentIdentity=value;},get setters(){return setters;},set entries(value){entries=value;},set readOnly(value){readOnly=value;},get sends(){return sends;},get props(){return rendered.props;},view:()=>View(rendered.props)});}
 finally{try{await act(async()=>root.unmount());}finally{actorScope.retire();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}}
}

for(const [variant,label] of [['numeric-points','numeric sketch'],['viewport-note','viewport'],['inline-highlight','highlight']])test(`mounted zero-journal unknown ${variant} remains raw-copyable without an empty-inventory claim or action`,()=>unknownFixture(async f=>{
 assert.match(text(f.view()),/No queued original requests/);const raw={schema:'future-'+variant,retained:{text:'exact local content'},operation:'not proof of issuance'};await act(async()=>f.setters.get(variant)(raw));const view=f.view();assert.match(text(view),/cannot be fully inventoried/);assert.doesNotMatch(text(view),/No queued original requests/);assert.equal(f.props.queued.length,0);assert.equal(f.props.unknown.length,0);const section=nodes(view).find(node=>node.props?.['aria-label']===`Unrecognized ${label} preparation recovery`),copy=nodes(section).find(node=>node.type==='textarea');assert.ok(section);assert.equal(copy.props['aria-label'],`Unrecognized ${label} preparation`);assert.equal(copy.props.readOnly,true);assert.deepEqual(JSON.parse(copy.props.value),raw);assert.equal(copy.props.autoFocus,undefined);assert.equal(copy.props.onChange,undefined);assert.equal(nodes(section).filter(node=>node.type==='button').length,0);assert.match(text(section),/Issued requests may still complete/);assert.equal(f.sends,0);
 await act(async()=>f.setters.get(variant)(null));assert.match(text(f.view()),/No queued original requests/);assert.equal(f.props.unrecognizedPreparations.length,0);
}));

test('all four known empty preparations are distinct from unknown content and do not invent uncertainty',()=>unknownFixture(async f=>{
 await act(async()=>{for(const variant of ['numeric-points','viewport-note','inline-highlight'])f.setters.get(variant)(makeSketchPreparation(f.identity,variant));f.setters.get('motif-match-batch')(motifPreparation(f.identity));});assert.equal(f.props.unrecognizedPreparation,false);assert.deepEqual(f.props.unrecognizedPreparations,[]);assert.match(text(f.view()),/No queued original requests/);assert.doesNotMatch(text(f.view()),/cannot be fully inventoried/);assert.equal(f.sends,0);
}));

test('mixed unknown preparation preserves canonical queued originals and missing references with read-only recovery guards',()=>unknownFixture(async f=>{
 const request={id:'mixed-original',...f.identity,type:'annotation',payload},retained={key:'mixed-key',status:'queued',request},submissions=['mixed-original','missing-original'].map((operationId,index)=>makeSketchSubmission(f.identity,'inline-highlight',{operationId,draftId:'mixed-draft-'+index,generation:0,payloadDigest:sketchPayloadDigest(payload)}));f.entries=[retained];f.readOnly=true;await act(async()=>{f.setters.get('numeric-points')({schema:'future-numeric',keep:'raw'});f.setters.get('inline-highlight')(makeSketchPreparation(f.identity,'inline-highlight',null,submissions));});await f.render();const view=f.view();assert.deepEqual(f.props.queued,[retained]);assert.equal(f.props.unknown.length,1);assert.equal(f.props.unknown[0].operationId,'missing-original');assert.match(text(view),/Original annotation · mixed-original/);assert.match(text(view),/Outcome unknown · missing-original/);assert.match(text(view),/cannot be fully inventoried/);assert.doesNotMatch(text(view),/No queued original requests/);assert.ok(nodes(view).filter(node=>node.type==='button').slice(0,2).every(node=>node.props.disabled));assert.equal(f.sends,0);assert.deepEqual(f.props.unrecognizedPreparations.map(item=>item.kind),['numeric-points']);
}));

test('mounted unknown preparation subscriptions isolate actor and workspace changes including retained old-store notifications',()=>unknownFixture(async f=>{
 const raw=label=>nodes(f.view()).find(node=>node.type==='textarea'&&node.props['aria-label']===label)?.props.value,copies=()=>nodes(f.view()).filter(node=>node.type==='textarea').map(node=>node.props.value);
 const a=f.identity,oldSetters=f.setters;await act(async()=>{for(const set of oldSetters.values())set({schema:'future',owner:'A'});});assert.equal(f.props.unrecognizedPreparation,true);assert.equal(f.props.unrecognizedPreparations.length,3);assert.equal(JSON.parse(raw('Unrecognized motif annotation preparation')).owner,'A');f.identity={...a,userId:'other-'+a.userId};await f.render();assert.match(text(f.view()),/No queued original requests/);assert.deepEqual(copies(),[]);f.identity={...a,workspaceId:'other-'+a.workspaceId};await f.render();assert.match(text(f.view()),/No queued original requests/);assert.deepEqual(copies(),[]);await act(async()=>f.setters.get('viewport-note')({schema:'future',owner:'B'}));await act(async()=>oldSetters.get('numeric-points')({schema:'future',owner:'A-late'}));assert.deepEqual(f.props.unrecognizedPreparations.map(item=>item.kind),['viewport-note']);assert.equal(JSON.parse(raw('Unrecognized viewport preparation')).owner,'B');assert.ok(copies().every(value=>!value.includes('A-late')));assert.equal(f.props.unrecognizedPreparation,false);assert.equal(f.sends,0);f.identity=a;await f.render();assert.equal(f.props.unrecognizedPreparation,true);assert.equal(f.props.unrecognizedPreparations.length,3);assert.equal(JSON.parse(raw('Unrecognized numeric sketch preparation')).owner,'A','retired actor setter cannot overwrite original A preparation');assert.equal(JSON.parse(raw('Unrecognized motif annotation preparation')).owner,'A');assert.ok(copies().every(value=>!value.includes('"owner":"B"')));
}));

test('actual App recovery delegates refuse retired actor/workspace/auth/history/navigation and active retries',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 function expression(name){const start=app.indexOf(name+'={')+name.length+2;assert.ok(start>name.length+1);let depth=1,i=start;for(;i<app.length&&depth;i++){if(app[i]==='{')depth++;if(app[i]==='}')depth--;}return app.slice(start,i-1);}
 const helperStart=app.indexOf('function canDispatchWorkspaceRecovery()');assert.ok(helperStart>=0);const brace=app.indexOf('{',helperStart);let depth=1,end=brace+1;for(;depth;end++){if(app[end]==='{')depth++;if(app[end]==='}')depth--;}
 for(const scenario of ['current','workspace','actor','unverified','history','navigation','viewer','active']){
  const calls=[],work={id:'w',owner:'u'},user={id:'u'},env={work,user,authIdentity:{current:{phase:'verified'}},workRef:{current:work},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},setSyncPaused:(...args)=>calls.push(args),recoveryRetry:{current:{workspaceId:'w',userId:'u',controller:{state:()=>({status:scenario==='active'?'waiting':'idle'}),start:()=>calls.push('retry')}}}};
  if(scenario==='workspace')env.workRef.current={id:'b',owner:'u'};if(scenario==='actor')env.statusIdentity.current.userId='b';if(scenario==='unverified')env.authIdentity.current.phase='unknown';if(scenario==='history')env.committedDraftAcceptance.current.historyIndex=1;if(scenario==='navigation')env.navigationPreviewRef.current={workspaceId:'w'};if(scenario==='viewer'){work.owner='other';work.roles={u:'viewer'};}
  env.canDispatchWorkspaceRecovery=Function('env','with(env){return ('+app.slice(helperStart,end)+')}')(env);
  for(const name of ['onResumeExisting','onRetryExisting'])Function('env','with(env){return ('+expression(name)+')}')(env)();
  assert.equal(calls.length,scenario==='current'?2:scenario==='active'?1:0,scenario);
 }
});

