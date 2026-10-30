import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {initialState,applyAction} from '../shared/model.js';
const require=createRequire(import.meta.url),source=await readFile(new URL('../src/use-workspace-resume.js',import.meta.url),'utf8');
const isolated=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace('import {readLocal,splitPresentation}', 'import {splitPresentation}').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  // Publish a newly opened workspace immediately.','  const {localStorage,readLocal,setTimeout,clearTimeout}=environment;\n  // Publish a newly opened workspace immediately.');
const {useWorkspaceResume,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
function workspace(id='A'){const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'hg38',chrom:'chr1',start:100,sequence:'ACGTACGTACGT',tracks:[]}});return {id,initial:state,state,events:[],revision:0};}
async function fixture(saved=null){const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20},root=createRoot(canvas),storage=new Map(),writes=[],reads=[],timers=new Map(),calls=[],notices=[];let next=0,throws=false;if(saved)storage.set('biolens:resume:u:A',saved);
 const environment={localStorage:{setItem(key,value){if(throws)throw Error('storage denied');const parsed=JSON.parse(value);writes.push({key,value:parsed});storage.set(key,parsed);}},readLocal:key=>{reads.push(key);return storage.has(key)?structuredClone(storage.get(key)):null;},setTimeout:(callback,delay)=>{timers.set(++next,{callback,delay});return next;},clearTimeout:id=>timers.delete(id)};
 setup(environment);let props={userId:'u',work:workspace(),historyIndex:null,view:{center:106,span:72},range:{start:0,end:1},selected:null,localBrowse:null,unresolvedResume:null,resumedWorkspace:{current:null},viewRef:{current:{center:106,span:72,dockOpen:true}},setView:value=>calls.push(['view',value]),setRange:value=>calls.push(['range',value]),setSelected:value=>calls.push(['selected',value]),setLocalBrowse:value=>calls.push(['browse',value]),setUnresolvedResume:value=>calls.push(['unresolved',value]),setNotice:value=>notices.push(value)};
 function Harness(input){useWorkspaceResume(input);useLayoutEffect(()=>{input.layoutProbe?.();});return null;}await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});return {storage,writes,reads,timers,calls,notices,get props(){return props;},set throws(value){throws=value;},async render(patch={}){props={...props,...patch};await act(async()=>root.render(React.createElement(Harness,props)));},async tick(){assert.equal(timers.size,1);const [id,timer]=timers.entries().next().value;assert.equal(timer.delay,250);timers.delete(id);await act(async()=>timer.callback());},async close(){await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};
}

test('production resume hook publishes workspace immediately then debounces position without rereading on caret changes',async()=>{
 const f=await fixture();try{await f.render();assert.deepEqual(f.writes,[{key:'biolens:resume:u',value:{workspaceId:'A'}}]);assert.deepEqual(f.reads,['biolens:resume:u:A']);assert.equal(f.timers.size,1);const timer=[...f.timers.keys()][0];await f.render({range:{start:3,end:7}});assert.equal(f.writes.length,1);assert.equal(f.reads.length,1);assert.equal(f.timers.has(timer),false);f.props.viewRef.current={center:109,span:42,dockOpen:true};await f.tick();assert.equal(f.writes.length,3);const saved=f.storage.get('biolens:resume:u:A');assert.deepEqual(saved.range,{start:3,end:7});assert.deepEqual(saved.view,{center:109,span:42});assert.equal(saved.sequenceRevision,'seed');assert.equal(saved.genome,'hg38');assert.equal(saved.start,100);
 }finally{await f.close();assert.equal(f.timers.size,0);}
});

test('an old resume timer cannot write between a newer React layout commit and passive cleanup',async()=>{
 const f=await fixture();try{
  await f.render();const retired=[...f.timers.values()][0].callback,writes=f.writes.length;let inspected=false;
  await f.render({range:{start:5,end:9},layoutProbe:()=>{inspected=true;retired();assert.equal(f.writes.length,writes,'the previous range cannot be persisted after the next range commits');}});
  assert.equal(inspected,true);await f.render({layoutProbe:undefined});await f.tick();assert.deepEqual(f.storage.get('biolens:resume:u:A').range,{start:5,end:9});
 }finally{await f.close();}
});

test('production resume hook restores resolved canonical view/range/feature and browsing context once per workspace',async()=>{
 const saved={revision:0,sequenceRevision:'seed',genome:'hg38',chrom:'chr1',start:100,range:{start:4,end:8},selected:{kind:'Gene',name:'Prior',start:104,end:108},view:{center:106.5,span:12},browseLocation:null},f=await fixture(saved);try{await f.render();assert.deepEqual(f.calls[0],['unresolved',null]);assert.deepEqual(f.calls.find(c=>c[0]==='range'),['range',{start:4,end:8}]);assert.equal(f.calls.find(c=>c[0]==='selected')[1].name,'Prior');assert.equal(f.calls.find(c=>c[0]==='view')[1].center,106.5);assert.equal(f.props.viewRef.current.span,12);assert.deepEqual(f.calls.find(c=>c[0]==='browse'),['browse',{workspaceId:'A',location:null}]);const count=f.calls.length;await f.render({view:{center:107,span:12}});assert.equal(f.calls.length,count);assert.equal(f.reads.length,1);await f.render({work:workspace('B')});assert.deepEqual(f.reads,['biolens:resume:u:A','biolens:resume:u:B']);assert.deepEqual(f.props.resumedWorkspace.current,{userId:'u',workspaceId:'B'});assert.equal(f.writes.at(-1).value.workspaceId,'B');
 }finally{await f.close();}
});

test('production resume hook retains unresolved prior targets instead of applying stale range or selected data',async()=>{
 const f=await fixture({revision:4,genome:'hg38',chrom:'chr1',start:100,selected:{name:'stale',start:100,end:101},range:{start:0,end:1},view:{center:100,span:20}});try{await f.render();const unresolved=f.calls.filter(c=>c[0]==='unresolved').at(-1)[1];assert.equal(unresolved.workspaceId,'A');assert.equal(unresolved.status,'unresolved');assert.equal(unresolved.priorContext.selected.name,'stale');assert.equal(f.calls.some(c=>c[0]==='range'||c[0]==='selected'||c[0]==='view'),false);
 }finally{await f.close();}
});

test('production resume hook cancels debounce for replay, missing identity and unmount while exact callback capture stays stable',async()=>{
 const f=await fixture(),other=[];try{await f.render();const timer=[...f.timers.keys()][0];await f.render({setNotice:value=>other.push(value)});assert.equal([...f.timers.keys()][0],timer);f.throws=true;await f.tick();assert.equal(f.notices.length,1);assert.equal(other.length,0);f.throws=false;await f.render({range:{start:2,end:3}});assert.equal(f.timers.size,1);await f.render({historyIndex:0});assert.equal(f.timers.size,0);const writes=f.writes.length;await f.render({historyIndex:1});assert.equal(f.writes.length,writes);await f.render({historyIndex:null,userId:null});assert.equal(f.timers.size,0);await f.render({userId:'u',work:null});assert.equal(f.timers.size,0);
 }finally{await f.close();assert.equal(f.timers.size,0);}
});

test('production resume hook saves only current workspace local browse and unresolved ownership, with original error notice',async()=>{
 const f=await fixture();try{await f.render({localBrowse:{workspaceId:'other',location:{chrom:'wrong'}},unresolvedResume:{workspaceId:'other',reason:'wrong'}});await f.tick();const saved=f.storage.get('biolens:resume:u:A');assert.equal(saved.unresolvedTarget,null);assert.notEqual(saved.browseLocation?.chrom,'wrong');await f.render({localBrowse:{workspaceId:'A',location:{chrom:'chr9'}},unresolvedResume:{workspaceId:'A',reason:'retained'}});await f.tick();assert.deepEqual(f.storage.get('biolens:resume:u:A').browseLocation,{chrom:'chr9'});assert.deepEqual(f.storage.get('biolens:resume:u:A').unresolvedTarget,{workspaceId:'A',reason:'retained'});f.throws=true;await f.render({work:workspace('B')});assert.equal(f.notices.at(-1),'Session position cannot be saved locally on this device.');
 }finally{await f.close();}
});

test('account changes restore the incoming user snapshot for the same shared workspace before persistence',async()=>{
 const saved={revision:0,sequenceRevision:'seed',genome:'hg38',chrom:'chr1',start:100,range:{start:1,end:3},selected:null,view:{center:103,span:12},browseLocation:null};
 const second={...saved,range:{start:5,end:9},view:{center:108,span:24}},f=await fixture(saved);
 try{
  f.storage.set('biolens:resume:other:A',second);await f.render();
  const retired=[...f.timers.values()][0].callback;
  await f.render({userId:null,work:null});assert.equal(f.timers.size,0);
  await f.render({userId:'other',work:workspace()});
  assert.deepEqual(f.reads,['biolens:resume:u:A','biolens:resume:other:A']);
  assert.deepEqual(f.calls.filter(([name])=>name==='range').at(-1),['range',second.range]);
  assert.equal(f.props.viewRef.current.center,108);assert.equal(f.props.viewRef.current.span,24);
  const writes=f.writes.length;await act(async()=>retired());assert.equal(f.writes.length,writes,'queued retired account callback cannot write');
  // Model the parent's commit of restored hook setters before the debounce.
  await f.render({range:second.range,view:second.view});await f.tick();
  assert.deepEqual(f.storage.get('biolens:resume:other:A').range,second.range);
  assert.deepEqual(f.storage.get('biolens:resume:other:A').view,second.view);
  const reads=f.reads.length;f.props.viewRef.current={center:110,span:18};
  await f.render({view:{center:110,span:18},range:{start:6,end:8}});
  await f.render({userId:null,work:null});await f.render({userId:'other',work:workspace()});
  assert.equal(f.reads.length,reads,'same-account transient verification does not restore over local work');
  assert.equal(f.props.viewRef.current.center,110);
 }finally{await f.close();}
});

test('resume identity distinguishes users even without an intervening empty workspace',async()=>{
 const f=await fixture();try{await f.render();await f.render({userId:'other'});await f.render({userId:'u'});
  assert.deepEqual(f.reads,['biolens:resume:u:A','biolens:resume:other:A','biolens:resume:u:A']);
  assert.deepEqual(f.props.resumedWorkspace.current,{userId:'u',workspaceId:'A'});
 }finally{await f.close();}
});

test('App retains original resume hook order and canonical state/ref owners with exact dependency semantics',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),resume=app.indexOf('  useWorkspaceResume('),search=app.indexOf('const epoch=++searchEpoch.current'),recovery=app.indexOf('  useWorkspaceRecovery(');assert.ok(resume>app.indexOf('  useAcknowledgedEditorDraft('));assert.ok(resume<search&&search<recovery);assert.match(app,/resumedWorkspace = useRef\(null\)/);assert.match(app,/resumedWorkspace,viewRef,setView,setRange,setSelected,setLocalBrowse,setUnresolvedResume,setNotice\}\)/);assert.match(source,/\[userId,work\?\.id,historyIndex\]/);assert.match(source,/\[userId,work\?\.id,work\?\.revision,view,range,selected,historyIndex,localBrowse,unresolvedResume\]/);assert.doesNotMatch(source,/useState|useSyncExternalStore/);assert.match(source,/useLayoutEffect/);assert.match(source,/committedPosition\.current!==position/);
});
