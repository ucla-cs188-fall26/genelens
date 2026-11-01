import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState} from '../shared/model.js';
import {transcriptContextModels} from '../shared/transcript-context.js';
import {useOwnedTranscriptPresentation} from '../src/use-owned-transcript-presentation.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const names=['nativeWorkspaceSource','fundedTranscriptCandidate','fundedTranscriptOrigin','preparedTranscripts','legacyTranscriptModels','transcriptModels'];
const statements=names.map(name=>{const line=app.split(/\r?\n/).find(line=>line.trimStart().startsWith(`const ${name}=`));assert.ok(line,`actual App ${name} declaration`);return line;}).join('\n');
const bind=new Function('React','useMemo','useOwnedTranscriptPresentation','transcriptContextModels',`return function actualRoute(env){const {publicationOwner,work,state,sceneLevel,historyIndex,draftPending,sourceData,matchingOverview,fundedOverviewSource,wideTrackView,overviewPublicationScope,referenceCatalog,canonicalTranscripts,selected,shownView,trackData}=env;${statements}\nreturn {owned:fundedTranscriptOrigin,candidate:fundedTranscriptCandidate,models:transcriptModels,preparation:fundedTranscriptOrigin?preparedTranscripts:undefined};}`);
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
async function fixture(run){let output,env,legacyCalls=0;const canvas={width:100,height:100},root=createRoot(canvas),route=bind(React,useMemo,useOwnedTranscriptPresentation,(...args)=>{legacyCalls++;return transcriptContextModels(...args);});
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:100,height:100,top:0,left:0},frameloop:'never',dpr:1});
 function Probe(){output=route(env);return null;}
 const state={...initialState(),genome:'hg38',chrom:'chr1',start:1000,sequence:'A'.repeat(120),tracks:[]};
 const base={publicationOwner:{readSupport:()=>({})},work:{id:'work',state},state,sourceData:state,sceneLevel:'sequence',historyIndex:null,draftPending:false,matchingOverview:null,fundedOverviewSource:undefined,wideTrackView:false,overviewPublicationScope:{},referenceCatalog:{status:'ready'},canonicalTranscripts:{status:'pending',sourceAdmitted:false,catalogue:null,isCurrent:()=>false},selected:null,shownView:{center:1060,span:120,geneView:false},trackData:{tracks:[{id:'genes',kind:'genes',features:[{id:'g',name:'G',start:1020,end:1100}]}]}};
 const render=async patch=>{env={...base,...patch};await act(async()=>root.render(React.createElement(Probe)));return output;};
 try{await run({render,base,get calls(){return legacyCalls;}});}finally{await act(async()=>root.unmount());}
}
test('actual recognized App reference route stays owned pending/unavailable and never invokes legacy constructor',async()=>fixture(async f=>{
 const pending=await f.render({});assert.equal(pending.candidate,true);assert.equal(pending.owned,true);assert.equal(pending.preparation.status,'pending');assert.deepEqual(pending.models,[]);assert.equal(f.calls,0);
 const failed=await f.render({canonicalTranscripts:{...f.base.canonicalTranscripts,status:'unavailable',sourceAdmitted:true}});assert.equal(failed.owned,true);assert.equal(failed.preparation.status,'unavailable');assert.deepEqual(failed.models,[]);assert.equal(f.calls,0);
 const remint=await f.render({canonicalTranscripts:{...f.base.canonicalTranscripts,sourceAdmitted:false}});assert.equal(remint.owned,true);assert.equal(f.calls,0);
}));
test('actual App history draft unowned and unrecognized routes preserve legacy staging',async()=>fixture(async f=>{
 for(const patch of [{historyIndex:1},{draftPending:true},{publicationOwner:{readSupport:()=>null}},{referenceCatalog:{status:'pending'}},{overviewPublicationScope:null}]){const before=f.calls,value=await f.render(patch);assert.equal(value.candidate,false);assert.equal(value.owned,false);assert.equal(value.preparation,undefined);assert.ok(f.calls>=before);assert.ok(f.calls>0);assert.equal(value.models.length,1);}
}));
