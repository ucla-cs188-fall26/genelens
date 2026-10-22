import test from 'node:test';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createPendingActionIdentities} from '../shared/pending-action-identities.js';
import {createWorkspaceTransport} from '../src/workspace-transport.js';
import {createPreparedAnnotationSubmitter} from '../src/prepared-annotation-submit.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import * as journal from '../src/recovery-journal.js';

const require=createRequire(import.meta.url);
let source=await readFile(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8');
const end=source.indexOf('  return endPhaseRender(phaseRender,<section');assert.ok(end>0);
source=source.slice(0,end)+" inspection.set(compact?'lens':'dock',{annotate,label,changeAnnotationLabel,annotationPreparation,commit,retry,annotationDNAReady,drain:()=>queue.current});return null;\n}\nexport const inspection=new Map();";
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.endsWith('ToolDraftStatus.jsx')?'const ToolDraftStatus=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'}),editor=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const callback=app.match(/onAnnotate=\{(\(payload,\{operationId,issueTicket\}=\{\}\)=>submitPreparedAnnotation\("annotation",payload,operationId,issueTicket\))\}/);
assert.ok(callback,'Actual App stable-ID callback must be present');
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes});return {promise,resolve}};

async function fixture(){
 const actorScope=createVerifiedToolActor("u");

 const previous={fetch:globalThis.fetch,storage:globalThis.localStorage,act:globalThis.IS_REACT_ACT_ENVIRONMENT};
 const stored=new Map();globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,String(value)),removeItem:key=>stored.delete(key),key:index=>[...stored.keys()][index]??null,get length(){return stored.size}};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'ACGTACGT',tracks:[]}}),workspaceId='inline-'+crypto.randomUUID(),serverWork={id:workspaceId,owner:'u',members:['u'],roles:{u:'owner'},initial:state,state,revision:0,events:[]};
 const refs={workRef:{current:structuredClone(serverWork)},statusIdentity:{current:{workspaceId,userId:'u'}},workingTargets:{current:new Map()},loadGeneration:{current:0},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},viewDirty:{current:false},viewRef:{current:state.view},submittedActions:{current:createPendingActionIdentities()},queue:{current:Promise.resolve()},recoveryRetry:{current:null}};
 const handlers=new Map();installWorkspaceMutationRoutes({post:(path,...handlersForPath)=>handlers.set(path,handlersForPath.at(-1))},{authorize(){},workspace:()=>serverWork,save:async()=>{},data:value=>structuredClone(value),broadcast(){}});
 const requests=[],errors=[];let loseAck=true,held=null;
 globalThis.fetch=async(url,options)=>{assert.equal(url,`/api/workspaces/${workspaceId}/events`);assert.equal(options.method,'POST');const body=JSON.parse(options.body);requests.push(body);if(held)await held.promise;let result;await handlers.get('/api/workspaces/:id/events')({body,auth:{userId:'u',user:{id:'u',name:'Fixture',color:'#123456'}}},{json:value=>{result=value},status(){return this}});if(loseAck){loseAck=false;throw Error('SIMULATED lost acknowledgment')}return {ok:true,json:async()=>result}};
 const input={...refs,user:{id:'u'},historyIndex:null,browsingReference:false};for(const name of ['invalidateModalOwner','setRange','setLensOpen','setSelected','setRecoveryCount','setNavigationPreview','setLocalBrowse','setFollowing','setStream','setPanel','setHover','setPropertiesOpen','setAdvancedEditing','setContextMenu','setInteractionMode','setLocalDraft','setWork','setView','setPresentation','setPendingActions','setModal'])input[name]=()=>{};input.fail=message=>errors.push(message);
 const transport=createWorkspaceTransport(input);
 const canvas={width:20,height:20},root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});let mounted=true;
 let selectedRange={start:1,end:3};
 function Harness({show=true}){const submitPreparedAnnotation=createPreparedAnnotationSubmitter({work:refs.workRef.current,user:{id:'u'},historyIndex:null,...refs,readCommittedHistory:()=>null,readJournalEntries:identity=>journal.list(identity),action:transport.action}),onAnnotate=Function('submitPreparedAnnotation','return '+callback[1])(submitPreparedAnnotation);return show?React.createElement(React.Fragment,null,...[false,true].map(compact=>React.createElement(editor.default,{key:compact?'lens':'dock',compact,state:refs.workRef.current.state,range:selectedRange,recoveryKey:workspaceId,userId:'u',isLive:true,annotationColor:'#123456',onAnnotate,onEdit:(payload,metadata)=>transport.action('edit',payload,false,null,metadata.operationId),acknowledgedEvents:refs.workRef.current.events,acknowledgedRevision:refs.workRef.current.revision,onError:message=>errors.push(message),readSubmissionEvidence:()=>({workspaceId,events:refs.workRef.current.events,journalEntries:journal.list({workspaceId,userId:'u'})}),submissionVersion:refs.workRef.current.revision}))):null}
 const render=async show=>act(async()=>root.render(React.createElement(Harness,{show})));await render(true);
 return {requests,errors,serverWork,workspaceId,refs,stored,render,transport,get current(){return editor.inspection},selectRange(value){selectedRange=value},loseAck(value){loseAck=value},hold(value){held=value},async close(){if(!mounted)return;mounted=false;if(held)held.resolve();await refs.queue.current.catch(()=>{});await act(async()=>root.unmount());actorScope.retire();if(previous.fetch===undefined)delete globalThis.fetch;else globalThis.fetch=previous.fetch;if(previous.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous.storage;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act}};
}

test('actual mounted lens/dock lost ACK and remount preserve one original journal ID until exact recovery',{timeout:30000},async()=>{
 const f=await fixture();try{
  await act(async()=>f.current.get('dock').changeAnnotationLabel({target:{value:'Original'}}));
  await act(async()=>f.current.get('dock').annotate());assert.equal(f.requests.length,1);assert.equal(f.serverWork.state.annotations.length,1);const original=f.requests[0].id;assert.equal(journal.list({workspaceId:f.workspaceId,userId:'u'})[0].request.id,original);
  await act(async()=>f.current.get('lens').annotate());await f.render(false);await f.render(true);await act(async()=>f.current.get('dock').annotate());assert.equal(f.requests.length,1);assert.equal(f.current.get('lens').label,'Original');
  const replay=await journal.replay({workspaceId:f.workspaceId,userId:'u',send:async request=>(await fetch(`/api/workspaces/${f.workspaceId}/events`,{method:'POST',body:JSON.stringify(request)})).json()});assert.equal(replay.status,'saved');assert.equal(f.requests[1].id,original);assert.equal(f.serverWork.state.annotations.length,1);
  f.transport.accept(structuredClone(f.serverWork));await f.render(true);assert.equal(f.current.get('dock').label,'');assert.equal(f.current.get('lens').label,'');
  await act(async()=>f.current.get('dock').changeAnnotationLabel({target:{value:'Original'}}));await act(async()=>f.current.get('dock').annotate());assert.notEqual(f.requests.at(-1).id,original);assert.equal(f.serverWork.state.annotations.length,2);
 }finally{await f.close()}
});

test('two current mounted surfaces synchronously claim one operation before a held response',{timeout:30000},async()=>{
 const f=await fixture(),gate=deferred();let first,second;try{f.loseAck(false);f.hold(gate);await act(async()=>f.current.get('dock').changeAnnotationLabel({target:{value:'Held'}}));await act(async()=>{first=f.current.get('dock').annotate();second=f.current.get('lens').annotate()});assert.equal(f.requests.length,1);gate.resolve();await act(async()=>{await first;await second});assert.equal(f.serverWork.state.annotations.length,1)}finally{gate.resolve();await Promise.allSettled([first,second]);await f.close()}
});

test('held and lost-ACK unequal-length DNA edit cannot annotate shadow coordinates; acknowledged retry enables canonical selection',{timeout:30000},async()=>{
 const f=await fixture(),gate=deferred();let draining;
 try{f.hold(gate);await act(async()=>f.current.get('dock').changeAnnotationLabel({target:{value:'After edit'}}));
  await act(async()=>{f.current.get('dock').commit({start:0,end:1,sequence:'TTTT'},4);draining=f.current.get('dock').drain()});
  assert.equal(f.current.get('dock').annotationDNAReady(),false);await act(async()=>f.current.get('dock').annotate());assert.equal(f.requests.filter(item=>item.type==='annotation').length,0);
  gate.resolve();await act(async()=>{await draining});assert.equal(f.current.get('dock').annotationDNAReady(),false);await act(async()=>f.current.get('dock').annotate());assert.equal(f.requests.filter(item=>item.type==='annotation').length,0);assert.equal(f.serverWork.state.sequence.length,11);
  f.hold(null);await act(async()=>{await f.current.get('dock').retry();await f.render(true)});f.selectRange({start:4,end:6});await f.render(true);assert.equal(f.current.get('dock').annotationDNAReady(),true);
  await act(async()=>f.current.get('dock').annotate());assert.equal(f.serverWork.state.annotations.length,1);assert.deepEqual([f.serverWork.state.annotations[0].start,f.serverWork.state.annotations[0].end],[4,6]);assert.equal(f.requests.filter(item=>item.type==='annotation').length,1);assert.equal(f.requests.filter(item=>item.type==='edit')[0].id,f.requests.filter(item=>item.type==='edit')[1].id);
 }finally{gate.resolve();if(draining)await draining;await f.close()}
});
