import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {parse} from '@babel/parser';

const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
const begin=app.indexOf('  async function changeWorkspace('),end=app.indexOf('  async function share(',begin);
assert.ok(begin>=0&&end>begin);const changeBody=app.slice(begin,end);
const modalSource=await readFile(new URL('../src/use-modal-session.js',import.meta.url),'utf8'),modalAst=parse(modalSource,{sourceType:'module'}),hook=modalAst.program.body.find(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.id?.name==='useModalSession').declaration;
const actualSetter=hook.body.body.flatMap(node=>node.type==='VariableDeclaration'?node.declarations:[]).find(node=>node.id?.name==='setModal')?.init?.arguments?.[0];assert.ok(actualSetter,'Actual modal intent callback must be found');
const bindModalSetter=new Function('session','writeModal','return ('+modalSource.slice(actualSetter.start,actualSetter.end)+');');
function fixture(initialHistory){
 const state={name:'A',genome:'custom',chrom:'A',sequence:'ACGT',annotations:[],freeformAnnotations:[]};
 const a={id:'A',owner:'u',revision:5,state},b={id:'B',owner:'u',revision:5,state:{...state,name:'B',chrom:'B',sequence:'TTGG'}};
 const authIdentity={current:{phase:'verified',userId:'u'}},workRef={current:a},statusIdentity={current:{userId:'u',workspaceId:'A'}},loadGeneration={current:0},session=createModalSession(modalOwnerKey('u','A'));
 let history=initialHistory,preview=null,resolve,playing=true,modal=null;const gate=new Promise(yes=>{resolve=yes}),calls=[];
 const reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef,statusIdentity,authIdentity,loadGeneration,readHistory:()=>history,readAccept:()=>assert.fail,setStatus:()=>{},request:async path=>{calls.push(['GET',path]);return gate}});
 const setHistoryIndex=value=>{history=value};
 const setPlaying=value=>{playing=value};
 // Actual useModalSession callback; only its React state publication is a
 // controlled scalar boundary in this existing pure reader/revision fixture.
 const setModal=bindModalSetter({current:session},value=>{modal=typeof value==='function'?value(modal):value;});
 const env={user:{id:'u'},authIdentity,statusIdentity,loadGeneration,workRef,readSavedWorkspace:reader.readSavedWorkspace,setHistoryIndex,setPlaying,setModal,
  invalidateModalOwner:(actor,id)=>session.observeOwner(modalOwnerKey(actor,id)),pauseReadRetryRecovery:()=>assert.fail('No explicit retry'),setStream:()=>{},fail:message=>assert.fail(message),
  accept:next=>{workRef.current=next;statusIdentity.current.workspaceId=next.id;session.observeOwner(modalOwnerKey('u',next.id));calls.push(['accept',next.id])}};
 const changeWorkspace=Function(...Object.keys(env),changeBody+'\nreturn changeWorkspace;')(...Object.values(env));
 function commands(){session.observeOwner(modalOwnerKey('u',workRef.current.id));return createWorkspaceRevisionCommands({work:workRef.current,user:env.user,historyIndex:history,readOnlyProject:false,state:{...state,sequence:'AC'},restorePreview:preview,bookmarkNameIntent:{current:0},workRef,statusIdentity,loadGeneration,
  captureModalSession:()=>session.capture(),isCurrentModalSession:token=>session.isCurrent(token),setModal,setRestorePreview:value=>{preview=value},setPlaying,setHistoryIndex,setNotice:()=>{},action:async(...args)=>calls.push(['action',workRef.current.id,...args])})}
 return {a,b,calls,workRef,changeWorkspace,commands,setHistoryIndex,capture:()=>session.capture(),isCurrent:token=>session.isCurrent(token),release:()=>resolve(b),get playing(){return playing},get history(){return history},get preview(){return preview}};
}

test('actual selector read started live is retired by historical preview intent; neither document is restored',{timeout:2000},async()=>{
 const f=fixture(null),before=f.capture(),pending=f.changeWorkspace({target:{value:'B'}});assert.equal(f.isCurrent(before),false,'Actual modal setter retires the prior intent synchronously');
 assert.equal(f.playing,false,'Workspace handoff intent stops playback before its saved read settles');
 try{f.setHistoryIndex(1);f.commands().previewRestore();const preview=f.preview;assert.equal(preview.workspaceId,'A');assert.equal(f.commands().restorePreviewCurrent(),true);f.release();await pending;
  assert.equal(f.workRef.current,f.a);assert.equal(f.history,1);assert.equal(f.preview,preview);assert.equal(f.commands().restorePreviewCurrent(),true);assert.equal(f.calls.some(c=>c[0]==='accept'||c[0]==='action'),false);assert.equal(f.b.state.sequence,'TTGG');
 }finally{f.release();await pending}
});

test('current historical selector may adopt equal-head B but old A confirmation dispatches no restoration',{timeout:2000},async()=>{
 const f=fixture(1),before=f.capture(),pending=f.changeWorkspace({target:{value:'B'}});assert.equal(f.isCurrent(before),false,'Actual modal setter retires the prior intent synchronously');
 assert.equal(f.playing,false,'Historical handoff intent stops playback before adoption');
 try{f.commands().previewRestore();const preview=f.preview,oldConfirmation=f.commands();assert.equal(oldConfirmation.restorePreviewCurrent(),true);assert.equal(preview.parentRevision,f.b.revision);f.release();await pending;
  assert.equal(f.workRef.current,f.b);assert.equal(f.history,null);assert.equal(f.preview,preview);assert.equal(f.commands().restorePreviewCurrent(),false);await oldConfirmation.confirmVersionRestore();await f.commands().confirmVersionRestore();
  assert.equal(f.calls.filter(c=>c[0]==='action').length,0);assert.equal(f.a.state.sequence,'ACGT');assert.equal(f.b.state.sequence,'TTGG');assert.deepEqual(f.calls,[['GET','/workspaces/B'],['accept','B']]);
 }finally{f.release();await pending}
});
