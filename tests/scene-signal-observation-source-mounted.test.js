import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

// The actual hook/React lifecycle runs. Only preparation is an argument-capture
// port; these assertions do NOT qualify native source/scientific authority.
const require=createRequire(import.meta.url),key='__signalSourceHookPort_'+process.pid,captures=[];
globalThis[key]=async(...args)=>{const value={track:args[0],projection:args[1],options:args[2]};captures.push(value);return value;};
let source=await readFile(new URL('../src/use-scene-signal-observation-source.js',import.meta.url),'utf8');
const dependency="import {prepareSceneSignalObservation,readSceneSignalObservationSourceIdentity} from './scene-signal-observation.js';";assert.ok(source.includes(dependency));
source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`).replace(dependency,`const prepareSceneSignalObservation=(...args)=>globalThis[${JSON.stringify(key)}](...args);const readSceneSignalObservationSourceIdentity=(track,options)=>({track,options});`);
const {useSceneSignalObservationSource}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function fixture(run){
 const reference={genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT'},state={genome:'custom',chrom:'SIMULATED-signal',start:0,sequence:'ACGT'.repeat(10),sequenceRevision:{id:'source-revision-A'},reference,view:{center:20,span:20}},workspace={id:'work-A',revision:1,state},scope={ledger:{},actorId:'actor-A',sessionToken:{}},publicationOwner={readSupport:()=>({scope})};
 let props={workspace,publicationOwner,state,historyIndex:null,draftPending:false,strand:'+',generation:1},prepare;
 function Host(){prepare=useSceneSignalObservationSource(props);return null;}
 const root=createRoot({width:20,height:20});await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});let closed=false;
 const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Host)));};
 const close=async()=>{if(closed)return;closed=true;await act(async()=>root.unmount());};
 try{await render({});await run({get prepare(){return prepare;},get props(){return props;},scope,render,close});}finally{await close();}
}
const invoke=prepare=>prepare({id:'SIMULATED-track'},{features:[]},{limit:160});

test('source identity lookup reads committed context without starting numeric preparation and retires with its owner',()=>fixture(async f=>{
 const prepare=f.prepare,track={id:'SIMULATED identity lookup'},before=captures.length,a=prepare.sourceIdentity(track),mapping=a.options.mapping;
 assert.equal(a.track,track);assert.equal(a.options.workspace,f.props.workspace);assert.equal(captures.length,before);
 const workspace={...f.props.workspace,revision:2,state:{...f.props.state,view:{center:21,span:19}}};await f.render({workspace,state:workspace.state});
 const b=prepare.sourceIdentity(track);assert.equal(b.options.workspace,workspace);assert.equal(b.options.mapping,mapping);assert.equal(b.options.isCurrent(),true);assert.equal(captures.length,before);
 await f.render({state:{...workspace.state,chrom:'other'}});assert.equal(prepare.sourceIdentity(track),null);
 const fresh=f.prepare;await f.close();assert.equal(fresh.sourceIdentity(track),null);
}));

test('reference browse forwards the actual evidence scope and keeps absolute mapping across streamed windows',()=>fixture(async f=>{
 const evidenceScope={ledger:{},actorId:'actor-A',sessionToken:{}},state={...f.props.state,genome:'hg38',chrom:'chr11',start:100,sequence:'ACGT',browsingReference:true};
 await f.render({state,evidenceScope});const prepare=f.prepare,a=await invoke(prepare),mapping=a.options.readMapping();
 assert.equal(a.options.evidenceScope,evidenceScope);assert.equal(mapping.genome,'hg38');assert.equal(mapping.chrom,'chr11');assert.equal(a.options.workspace.state.genome,'custom','display mapping is distinct from the native construct');
 assert.equal(mapping.start,null);assert.equal(mapping.sequence,null);assert.equal(mapping.reference,null);
 const workspace={...f.props.workspace,revision:2};await f.render({workspace,state:{...state,start:200,end:240,sequence:'TTTT',reference:{changed:true},sequenceRevision:{id:'stream-B'}},generation:9});
 assert.equal(f.prepare,prepare);assert.equal(a.options.readMapping(),mapping);assert.equal(a.options.readWorkspace(),workspace);assert.equal(a.options.sourceSignal.aborted,false);assert.equal(a.options.isCurrent(),true);
}));

for(const field of ['ledger','actorId','sessionToken'])test(`reference evidence ${field} replacement retires the old source port`,()=>fixture(async f=>{
 const evidenceScope={ledger:{},actorId:'actor-A',sessionToken:{}};await f.render({evidenceScope,state:{...f.props.state,browsingReference:true}});
 const prepare=f.prepare,a=await invoke(prepare);await f.render({evidenceScope:{...evidenceScope,[field]:field==='actorId'?'actor-B':{}}});
 assert.equal(a.options.sourceSignal.aborted,true);assert.equal(await invoke(prepare),null);
}));

test('reference browse can forward evidence without native support but loses that port when evidence retires',()=>fixture(async f=>{
 const evidenceScope={ledger:{},actorId:'actor-A',sessionToken:{}};await f.render({publicationOwner:{readSupport:()=>null},evidenceScope,state:{...f.props.state,browsingReference:true}});
 const prepare=f.prepare,a=await invoke(prepare);assert.equal(a.options.scope,undefined);assert.equal(a.options.evidenceScope,evidenceScope);
 await f.render({evidenceScope:null});assert.equal(a.options.sourceSignal.aborted,true);assert.equal(await invoke(prepare),null);assert.equal(await invoke(f.prepare),null);
}));

test('neutral VIEW wrapper and numeric bounds keep source function/mapping/signal while committed workspace reader advances',()=>fixture(async f=>{
 const first=f.prepare,a=await invoke(first),mapping=a.options.readMapping(),signal=a.options.sourceSignal;
 const nextState={...f.props.state,view:{center:21,span:19}},next={...f.props.workspace,revision:2,state:nextState};
 await f.render({workspace:next,state:nextState,min:11.5,max:30.5});
 assert.equal(f.prepare,first);const b=await invoke(f.prepare);assert.equal(b.options.readMapping(),mapping);assert.equal(b.options.sourceSignal,signal);assert.equal(signal.aborted,false);assert.equal(a.options.readWorkspace(),next);assert.equal(a.options.isCurrent(),true);assert.equal(b.options.workspace,next);assert.equal(b.options.limit,160);
}));

for(const [name,change]of [
 ['source bases',f=>({state:{...f.props.state,sequence:'T'+f.props.state.sequence.slice(1)}})],
 ['source revision',f=>({state:{...f.props.state,sequenceRevision:{id:'source-revision-B'}}})],
 ['locus',f=>({state:{...f.props.state,chrom:'other'}})],
 ['assembly',f=>({state:{...f.props.state,genome:'hg38'}})],
 ['source offset',f=>({state:{...f.props.state,start:10}})],
 ['reference mapping',f=>({state:{...f.props.state,reference:{...f.props.state.reference,start:1}}})],
 ['history zero',()=>({historyIndex:0})],
 ['pending DNA draft',()=>({draftPending:true})],
 ['reference browsing',f=>({state:{...f.props.state,browsingReference:true}})],
 ['strand',()=>({strand:'-'})],
 ['load generation',()=>({generation:2})],
 ['workspace',f=>({workspace:{...f.props.workspace,id:'work-B'}})],
 ['publication actor',f=>{f.scope.actorId='actor-B';return {};}],
 ['publication session',f=>{f.scope.sessionToken={};return {};}],
 ['publication ledger',f=>{f.scope.ledger={};return {};}],
 ['publication owner',f=>({publicationOwner:{readSupport:()=>({scope:f.scope})}})],
 ['publication unavailable',()=>({publicationOwner:{readSupport:()=>null}})]
])test(`${name} retires the original source capability and cannot revive it through ABA`,()=>fixture(async f=>{
 const original=f.props,originalScope={...f.scope},old=f.prepare,a=await invoke(old),count=captures.length;await f.render(change(f));
 assert.notEqual(f.prepare,old);assert.equal(a.options.sourceSignal.aborted,true);assert.equal(a.options.isCurrent(),false);assert.equal(a.options.readWorkspace(),undefined);assert.equal(a.options.readMapping(),undefined);assert.equal(await invoke(old),null);assert.equal(captures.length,count);
 if(name==='history zero'||name==='pending DNA draft'||name==='reference browsing'){assert.equal(await invoke(f.prepare),null);assert.equal(captures.length,count);}
 Object.assign(f.scope,originalScope);await f.render(original);assert.equal(a.options.isCurrent(),false);assert.equal(await invoke(old),null);assert.notEqual(await invoke(f.prepare),null);
}));

test('caller construction abort is combined with but never retires the biological source lifetime',()=>fixture(async f=>{
 const prepare=f.prepare,caller=new AbortController(),a=await prepare({id:'track'},{features:[]},{limit:48,signal:caller.signal});assert.notEqual(a.options.signal,a.options.sourceSignal);assert.equal(a.options.signal.aborted,false);
 caller.abort();assert.equal(a.options.signal.aborted,true);assert.equal(a.options.sourceSignal.aborted,false);assert.equal(a.options.isCurrent(),true);assert.equal(f.prepare,prepare);const b=await invoke(prepare);assert.equal(b.options.sourceSignal,a.options.sourceSignal);assert.equal(b.options.signal.aborted,false);
}));

test('actual unmount retires source signal and committed reader without another preparation call',()=>fixture(async f=>{
 const old=f.prepare,a=await invoke(old),count=captures.length;await f.close();assert.equal(a.options.sourceSignal.aborted,true);assert.equal(a.options.isCurrent(),false);assert.equal(a.options.readWorkspace(),undefined);assert.equal(await invoke(old),null);assert.equal(captures.length,count);
}));
