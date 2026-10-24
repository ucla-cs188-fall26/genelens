import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useEvidenceTracks} from '../src/useEvidenceTracks.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {createEvidenceResourceGovernor,createGovernedEvidenceResourceLedger} from '../shared/evidence-resource-governor.js';
import {evidenceSourceIdentity} from '../shared/evidence-source-identity.js';
import {evidenceRetrievalIdentity} from '../shared/evidence-retrieval-state.js';
const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),zero={readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0},intents=['a','b'].map(id=>({id,catalogId:'catalog-'+id,sourceTrack:'provider-'+id,source:'UCSC',assembly:'hg38',kind:'signal'}));
const sourceKey=intent=>JSON.stringify([evidenceRetrievalIdentity(intent,'hg38','workspace'),evidenceSourceIdentity(intent)]);
async function fixture(run){
 const previous={fetch:globalThis.fetch,set:globalThis.setTimeout,clear:globalThis.clearTimeout,act:globalThis.IS_REACT_ACT_ENVIRONMENT},scope={actorId:'actor',sessionToken:{}},governor=createEvidenceResourceGovernor(policy.aggregate),ledger=createGovernedEvidenceResourceLedger({...scope,...policy.evidence,governor,isCurrent:()=>true}),requests=[],timers=new Map();let root,current,selection=null,next=0;
 const acquisition={...scope,catalog:[],resources:{...policy.evidence,ledger},dependencyScope:{workspaceId:'workspace',isCurrent:()=>true}};
 const state={tracks:[],trackIntents:intents,overlays:{}},location={genome:'hg38',chrom:'chr1',size:1024},view={center:512,span:1024};
 function Harness(){current=useEvidenceTracks(state,location,view,true,'workspace',null,{...acquisition,selectedDependency:selection});return null;}
 const render=async()=>act(async()=>{root.render(React.createElement(Harness));for(let i=0;i<120;i++)await Promise.resolve();});
 const fire=async()=>{const entries=[...timers];timers.clear();await act(async()=>{for(const [,callback]of entries)callback();for(let i=0;i<120;i++)await Promise.resolve();});};
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.fetch=(raw,{signal})=>new Promise((resolve,reject)=>{const request={url:new URL(raw,'http://fixture'),signal};requests.push(request);signal.addEventListener('abort',()=>reject(new DOMException('Controlled request retired','AbortError')),{once:true});});
  globalThis.setTimeout=(callback,delay,...args)=>{if(delay!==100)return previous.set(callback,delay,...args);const id={timer:++next};timers.set(id,()=>callback(...args));return id;};globalThis.clearTimeout=id=>timers.delete(id)||previous.clear(id);
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await fire();
  await run({requests,governor,ledger,get current(){return current;},select:async(value='a')=>{selection=value===null?null:{token:{},isCurrent:()=>true,sourceKeys:[sourceKey(intents.find(row=>row.id===value))]};await render();await fire();}});
 }finally{try{if(root)await act(async()=>root.unmount());await Promise.resolve();ledger.dispose();governor.dispose();assert.deepEqual(governor.diagnostics().used,zero);assert.equal(timers.size,0);}finally{globalThis.fetch=previous.fetch;globalThis.setTimeout=previous.set;globalThis.clearTimeout=previous.clear;if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;}}
}
test('actual governed hook adds selected contextual body under saturated ordinary E2 without aborting ordinary sources or dropping UI intent',()=>fixture(async f=>{
 assert.equal(f.requests.length,2);const ordinary=[...f.requests];assert.deepEqual(f.current.tracks.map(row=>row.id),['a','b']);await f.select('a');assert.equal(f.requests.length,3,'current selected canonical source creates separately accounted P2 demand');const selected=f.requests[2];assert.equal(selected.url.searchParams.get('context'),'selected-evidence');assert.equal(selected.url.searchParams.get('workspaceId'),'workspace');assert.equal(selected.url.searchParams.get('id'),'catalog-a');assert.equal(f.governor.diagnostics().used.readers,3);assert.ok(ordinary.every(row=>!row.signal.aborted));assert.deepEqual(f.current.tracks.map(row=>row.id),['a','b']);
}));
test('actual hook selection retirement and A B A replacement release only contextual demand preserving ordinary acquisition',()=>fixture(async f=>{
 const ordinary=[...f.requests];await f.select('a');assert.equal(f.requests.length,3);const a=f.requests[2];await f.select('b');assert.equal(a.signal.aborted,true);assert.ok(ordinary.every(row=>!row.signal.aborted));assert.equal(f.requests.at(-1).url.searchParams.get('id'),'catalog-b');const b=f.requests.at(-1);await f.select(null);assert.equal(b.signal.aborted,true);assert.ok(ordinary.every(row=>!row.signal.aborted));await f.select('a');assert.equal(f.requests.at(-1).url.searchParams.get('context'),'selected-evidence');assert.notEqual(f.requests.at(-1),a);
}));
