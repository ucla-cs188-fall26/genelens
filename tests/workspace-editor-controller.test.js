import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,Suspense,startTransition} from 'react';
import {createRoot} from '@react-three/fiber';
import {useAcknowledgedEditorDraft,useEditorDraftAcceptance,useAutomaticDraftContext,createWorkspaceDraftCommands} from '../src/workspace-editor-controller.js';
import {initialState,applyAction,inverseAction} from '../shared/model.js';

const workspace=()=>({id:'A',state:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',sequenceRevision:{id:'r1'}}});
const draft=()=>({owner:'A',genome:'custom',chrom:'x',start:0,sequence:'TCGT',sequenceRevision:{id:'op1'},operationId:'op1'});
async function fixture(){
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),work=workspace(),events=[],workRef={current:work},context={current:null};let captured,block=false;
 const pending=new Promise(()=>{}),publisher={invalidateDraft(value){events.push(['invalidate',value]);},reconcileContext(){events.push(['reconcile',context.current]);}};
 let props={work,historyIndex:null,workRef,automaticPublisher:publisher,setLocalDraft(value){events.push(['draft',value]);},localDraft:null,browsingOutsideProject:false,sourceData:null,draftPending:false,automaticPublicationContext:context};
 function Harness(input){useAcknowledgedEditorDraft(input);const result=useEditorDraftAcceptance(input);useAutomaticDraftContext(input);captured=result;if(block)throw pending;return null;}
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 return {events,context,workRef,get value(){return captured;},get props(){return props;},async render(change={},suspend=false){props={...props,...change};block=suspend;await act(async()=>{const element=React.createElement(Suspense,{fallback:null},React.createElement(Harness,props));if(suspend)startTransition(()=>root.render(element));else root.render(element);});},async close(){await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}};
}

test('production acceptance publishes one stable layout ref, invalidates before draft and rejects old locus/replay/unmount',async()=>{
 const f=await fixture();let old;try{await f.render();const ref=f.value.committedDraftAcceptance;old=f.value.onEditorDraft;assert.equal(ref.current.historyIndex,null);assert.equal(old(draft()),true);assert.deepEqual(f.events.slice(-2).map(x=>x[0]),['invalidate','draft']);await f.render({work:{...f.props.work,state:{...f.props.work.state,sequence:'CCCC'}}});assert.equal(f.value.committedDraftAcceptance,ref);assert.equal(f.value.onEditorDraft,old);await f.render({historyIndex:0});assert.equal(old(draft()),false);await f.render({historyIndex:null,work:{...f.props.work,id:'B'}});assert.equal(old(draft()),false);
 }finally{const ref=f.value.committedDraftAcceptance;await f.close();assert.equal(ref.current,null);assert.equal(old(draft()),false);}
});

test('suspended replay render does not publish future acceptance before layout commit',async()=>{
 const f=await fixture();try{await f.render();const ref=f.value.committedDraftAcceptance,handler=f.value.onEditorDraft;await f.render({historyIndex:1},true);assert.equal(ref.current.historyIndex,null);assert.equal(handler(draft()),true);await f.render({historyIndex:1});assert.equal(ref.current.historyIndex,1);assert.equal(handler(draft()),false);}finally{await f.close();}
});

test('production ACK effect requires exact operation and functional updater protects a newer draft',async()=>{
 const f=await fixture();try{const original=draft(),updates=[];await f.render({localDraft:original,setLocalDraft:value=>updates.push(value)});assert.equal(updates.length,0);const acknowledged={...f.props.work,state:{...f.props.work.state,sequence:'TCGT',sequenceRevision:{id:'op1'}}};await f.render({work:acknowledged});assert.equal(updates.length,1);assert.equal(updates[0](original),null);const newer={...original,operationId:'op2',sequenceRevision:{id:'op2'}};assert.equal(updates[0](newer),newer);}finally{await f.close();}
});

test('production context layout writes the canonical draft/reference context before reconcile',async()=>{
 const f=await fixture();try{await f.render({draftPending:true,localDraft:draft()});assert.equal(f.context.current.sequence,'TCGT');assert.equal(f.context.current.revision,'op1');assert.equal(f.events.at(-1)[1],f.context.current);await f.render({browsingOutsideProject:true,sourceData:{genome:'hg38',chrom:'chr2',start:50,sequence:'GG'}});assert.equal(f.context.current.domain,'reference');assert.equal(f.context.current.chrom,'chr2');assert.equal(f.context.current.revision,'initial');assert.equal(f.events.at(-1)[1],f.context.current);}finally{await f.close();}
});

test('actual draft command factory preserves synchronous guards, retry owner and render-captured manual edit',async()=>{
 const initial=initialState(),load={id:'load',userId:'u',revision:1,type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',source:'SIMULATED'}},work={id:'A',initial,events:[load],revision:1,state:applyAction(initial,load)},calls=[],workRef={current:work},controller={state:()=>({status:'pending'}),start:value=>calls.push(['retry',value])},input={state:work.state,work,user:{id:'u'},workRef,recoveryRetry:{current:{workspaceId:'A',userId:'u',controller}},action:async(...args)=>{calls.push(args);if(args[4]==='op1')return {};const event={id:args[4],userId:'u',revision:2,type:args[0],payload:args[1],inverse:inverseAction(work.state,{type:args[0],payload:args[1]})};workRef.current={...work,events:[load,event],revision:2,state:applyAction(work.state,event)};return event;},range:{start:2,end:4},editSequence:' A C\n',setNotice:value=>calls.push(['notice',value]),fail:value=>calls.push(['fail',value])};
 const commands=createWorkspaceDraftCommands(input);assert.equal(calls.length,0);await commands.editDNA({sequence:'TT'},{expectedSequence:'ACGT',operationId:'op1',retry:true});assert.deepEqual(calls[0],['retry',{status:'saved'}]);assert.deepEqual(calls[1],['edit',{sequence:'TT'},false,null,'op1']);await commands.applyEdit('insert');assert.deepEqual(calls[2].slice(0,4),['edit',{start:2,end:2,sequence:'AC'},false,null]);assert.equal(typeof calls[2][4],'string');assert.match(calls[3][1],/version history/);workRef.current={...work,id:'B'};await assert.rejects(commands.editDNA({}, {expectedSequence:'ACGT'}),/Workspace switched/);workRef.current={...work,state:{...work.state,sequence:'GG'}};await assert.rejects(commands.editDNA({}, {expectedSequence:'ACGT'}),/DNA changed/);const guarded=createWorkspaceDraftCommands({...input,state:{selection:{kind:'interval-set'}}});await assert.rejects(guarded.editDNA({},{}),/contiguous/);await guarded.applyEdit('delete');assert.equal(calls.at(-1)[0],'fail');
});

test('App preserves all three original lifecycle slots and deferred readers with exact dependency arrays',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/workspace-editor-controller.js',import.meta.url),'utf8');
 const ack=app.indexOf('  useAcknowledgedEditorDraft('),resume=app.indexOf('  useWorkspaceResume('),accept=app.indexOf('const {committedDraftAcceptance,onEditorDraft}=useEditorDraftAcceptance('),context=app.indexOf('  useAutomaticDraftContext(');assert.ok(ack>=0&&ack<resume&&resume<accept&&accept<context);assert.match(app,/readCommittedDraftAcceptance:\(\)=>committedDraftAcceptance.current/);assert.equal((source.match(/committedDraftAcceptance=useRef\(null\)/g)||[]).length,1);assert.match(source,/\[work,historyIndex\]/);assert.match(source,/\[work\?\.id,work\?\.state.genome,work\?\.state.chrom,work\?\.state.start,automaticPublisher\]/);assert.match(source,/\[work,historyIndex,browsingOutsideProject,sourceData,draftPending,localDraft\]/);assert.match(source,/\[work\?\.id,work\?\.state.sequence,work\?\.state.sequenceRevision\?\.id,localDraft\]/);assert.doesNotMatch(app,/function editDNA\(|function applyEdit\(|committedDraftAcceptance=useRef/);
});
