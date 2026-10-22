import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceNavigation} from '../src/workspace-navigation.js';
import {initialState,applyAction} from '../shared/model.js';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useDocumentOpenReadLifetime} from '../src/use-document-open-read-lifetime.js';
import {createWorkspaceAuthTransitions} from '../src/workspace-auth-transitions.js';
function fixture(){
 const state=initialState(),work={id:'work',owner:'actor',state},actions=[],errors=[],documentOpenRead={current:null};
 const input={work,user:{id:'actor'},state,historyIndex:null,workRef:{current:work},statusIdentity:{current:{workspaceId:'work',userId:'actor'}},loadGeneration:{current:0},navigationPreviewRef:{current:null},workingTargets:{current:new Map()},viewRef:{current:state.view},viewDirty:{current:false},viewTimer:{current:null},gestureSamples:{current:[]},readCommittedDraftAcceptance:()=>({historyIndex:null}),documentOpenRead,sourceIntentContextOwned:true,refreshList:async()=>{},fail:error=>errors.push(error)};
 for(const key of ['setNavigationPreview','setLocalBrowse','setView','setStream','setSelected','setHover','setLensOpen','setRange','setBusy','setMatches','setSearch','setReplayView','setNotice'])input[key]=()=>{};
 input.action=async(type,payload,_unused,generation)=>{if(generation!=null&&generation!==input.loadGeneration.current)return;actions.push({type,payload});input.workRef.current={...input.workRef.current,state:applyAction(input.workRef.current.state,{type,payload})};};input.accept=work=>{input.workRef.current=work;input.loadGeneration.current++;input.statusIdentity.current.workspaceId=work.id;};
 return {input,actions,errors,create:()=>createWorkspaceNavigation(input)};
}
test('actual document-open replacement aborts old fetch across fresh navigation factories and preserves latest durable load only',async()=>{
 const before=globalThis.fetch,requests=[],f=fixture();globalThis.fetch=(url,options)=>new Promise(resolve=>requests.push({url:new URL(url,'http://local'),options,resolve}));
 const respond=request=>request.resolve({ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start:Number(request.url.searchParams.get('start')),end:Number(request.url.searchParams.get('end')),sequence:'NNNN',source:'UCSC',tracks:[]})});
 try{const first=f.create().loadRegion('hg38','chr1',0,4),second=f.create().loadRegion('hg38','chr1',10,14);assert.equal(requests.length,2);assert.equal(requests[0].options.signal?.aborted,true,'prior owned document read aborts immediately');assert.equal(requests[1].options.signal.aborted,false);assert.equal(requests[1].url.searchParams.get('purpose'),'visible-sequence');respond(requests[0]);await first;assert.equal(f.actions.length,0);respond(requests[1]);assert.equal(await second,true);assert.deepEqual(f.actions.map(item=>item.type),['load']);assert.equal(requests.length,2,'source-intent owner replaces post-load combined sequence/track read');assert.equal(f.actions[0].payload.sequence,'NNNN');assert.deepEqual(f.errors,[]);
 }finally{globalThis.fetch=before;for(const request of requests)respond(request);}
});
test('actual document-open positive ACK remains load-only with source-intent context enabled',async()=>{
 const before=globalThis.fetch,requests=[],f=fixture();globalThis.fetch=async(url,options)=>{requests.push({url:new URL(url,'http://local'),options});return {ok:true,json:async()=>({genome:'hg38',chrom:'chr1',start:0,end:4,sequence:'NNNN',source:'UCSC',tracks:[]})};};
 try{assert.equal(await f.create().loadRegion('hg38','chr1',0,4),true);await Promise.resolve();assert.equal(requests.length,1,'optional acquisition belongs to shared evidence intent, not another region request');assert.deepEqual(f.actions.map(item=>item.type),['load']);assert.equal(f.input.workRef.current.state.sequence,'NNNN');}
 finally{globalThis.fetch=before;}
});
test('actual lifetime hook retains valid own-generation handoff, aborts invalid current reads and unmounts without cancelling durable events',async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT,ref={current:null};let root,live=true;
 function Harness(){useDocumentOpenReadLifetime(ref);return null;}
 const render=()=>act(async()=>root.render(React.createElement(Harness)));
 try{globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();const first=new AbortController();ref.current={controller:first,isCurrent:()=>live};await render();assert.equal(first.signal.aborted,false,'valid active guard, not generation dependency, controls retention');live=false;await render();assert.equal(first.signal.aborted,true);assert.equal(ref.current,null);const second=new AbortController();ref.current={controller:second,isCurrent:()=>true};await act(async()=>root.unmount());root=null;assert.equal(second.signal.aborted,true);assert.equal(ref.current,null);
 }finally{if(root)await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
test('actual canonical auth retirement synchronously aborts disposable read after handle verification',()=>{
 const controller=new AbortController(),documentOpenRead={current:{controller,isCurrent:()=>true}},authIdentity={current:{phase:'verified',userId:'actor'}},handle={token:{}},input={documentOpenRead,authController:{current:{isCurrent:()=>false}},authFlight:{current:null},authIdentity,workRef:{current:null},statusIdentity:{current:{userId:'actor'}},loadGeneration:{current:0},workspaceListRequest:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},navigationPreviewRef:{current:null},socket:{current:null},recoveryRetry:{current:null},captureModalSession:()=>({})};
 for(const key of ['setNavigationPreview','setWork','setWorkspaces','setPeers','setOnline','setPlaying','setModal','setAuthPhase','setAuthSessionError','setAuthDocumentError','setBusy'])input[key]=()=>{};
 const transitions=createWorkspaceAuthTransitions(input);assert.equal(transitions.retireAuthWorkspace(handle,'reconcile'),null);assert.equal(controller.signal.aborted,false,'unverified stale retirement cannot cancel current read');input.authController.current.isCurrent=()=>true;transitions.retireAuthWorkspace(handle,'reconcile');assert.equal(controller.signal.aborted,true);assert.equal(documentOpenRead.current,null);assert.equal(authIdentity.current.phase,'pending');
});
