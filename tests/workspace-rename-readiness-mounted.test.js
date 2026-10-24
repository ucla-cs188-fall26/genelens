import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useMemo,useLayoutEffect} from 'react';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {transform} from 'esbuild';
import {useModalSession} from '../src/use-modal-session.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {useWorkspaceRename} from '../src/use-workspace-rename.js';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {createWorkspaceMenuCommandHandlers} from '../shared/workspace-menu-commands.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {renameOriginalTransport} from './helpers/rename-original-transport.js';
import {initialState,applyAction} from '../shared/model.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),dialogs=[],openers=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='JSXElement'&&node.openingElement.name?.name==='RenameWorkspaceDialog')dialogs.push(node);if(node.type==='JSXAttribute'&&node.name?.name==='onRename')openers.push(node.value.expression);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}walk(ast);assert.equal(dialogs.length,1);assert.ok(openers.length>=1);
const jsx=(await transform('function actualDialog(){return '+source.slice(dialogs[0].start,dialogs[0].end)+';}',{loader:'jsx',format:'esm'})).code,renderDialog=new Function('env','with(env){'+jsx+';return actualDialog();}'),openDialog=new Function('env','with(env){return ('+source.slice(openers[0].start,openers[0].end)+');}');
const appFunction=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const renameDeclarations=appFunction.body.body.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>['renameSession','renameOwner','renameDraft'].includes(item.id?.name)));
assert.equal(renameDeclarations.length,3);
const actualRename=new Function('env','with(env){return function(){'+renameDeclarations.map(node=>source.slice(node.start,node.end)).join('\n')+';return renameDraft;};}');
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};}
// Complete actual dialog and Modal execute their hooks. Native hosts are the
// controlled boundary; actual transport/journal/api execute against held HTTP.
// This is not browser focus or real server authorization/persistence proof.
async function fixture(run){
 const actorId='SIMULATED-rename-actor',actor=createVerifiedToolActor(actorId),gate=deferred(),calls=[],jobs=[],state=applyAction(initialState(),{type:'load',payload:{name:'Original workspace',sequence:'ACGT',genome:'custom',chrom:'SIMULATED',start:0}}),work={id:'SIMULATED-rename-work',owner:actorId,roles:{[actorId]:'owner'},state,initial:state,revision:0,events:[]},before=structuredClone(work),session={phase:'verified',userId:actorId},authIdentity={current:session},workRef={current:work},statusIdentity={current:{userId:actorId}},committedDraftAcceptance={current:{historyIndex:null}};let current,refreshes=0;
 const transport=renameOriginalTransport({workRef,statusIdentity,actorId,gate});let canEdit=true;
 const action=(type,payload)=>{calls.push({type,payload:structuredClone(payload)});return transport.action(type,payload);};
 function Probe({Component}){
  const [modal,setModal,captureModalSession,isCurrentModalSession]=useModalSession(actorId,work.id);
  let renameDraft;
  const workspaceCommands=useWorkspaceCommands({actorId,workspaceId:work.id,sessionToken:session,verified:true,context:{canEdit},handlers:createWorkspaceMenuCommandHandlers({onRenameWorkspace:()=>renameDraft.open()}),isCurrent:()=>authIdentity.current===session});
  const env={React,RenameWorkspaceDialog:Component,useMemo,useWorkspaceRename,authIdentity,user:{id:actorId},work:workRef.current,historyIndex:null,workRef,statusIdentity,committedDraftAcceptance,workspaceCommands,modal,setModal,captureModalSession,isCurrentModalSession,action,refreshList:()=>{refreshes++;},recoveryJournal:transport.recoveryJournal,setNotice:()=>{}};
  renameDraft=actualRename(env)();env.renameDraft=renameDraft;
  useLayoutEffect(()=>{openDialog(env)();},[]);useLayoutEffect(()=>{current={newName:renameDraft.name,modal,renameDraft};});return modal==='rename'?renderDialog(env):null;
 }
 return mountedChrome('WorkspaceCreationDialogs',{},async f=>{
  const input=()=>f.env.nativeNodes().find(node=>node.tag==='input'&&node.props['aria-label']==='Workspace name'),save=()=>f.env.nativeNodes().find(node=>node.tag==='button'&&node.props.children==='Save name');
  const change=async text=>act(async()=>input().props.onChange({target:{value:text}})),click=async callback=>act(async()=>{const pending=(callback||save().props.onClick)();if(pending?.then){pending.catch(()=>{});jobs.push(pending);}}),settle=async error=>act(async()=>{if(error)gate.reject(error);else gate.resolve();await Promise.allSettled(jobs);});
  const receive=async(type,payload)=>{const event={id:'SIMULATED-received-'+(workRef.current.revision+1),revision:workRef.current.revision+1,userId:'SIMULATED-collaborator',type,payload};const next={...workRef.current,state:applyAction(workRef.current.state,event),revision:event.revision,events:[...workRef.current.events,event]};transport.accept(next);await f.render({});return next;};
  const permission=async value=>{canEdit=value;workRef.current={...workRef.current,owner:value?actorId:'SIMULATED-other-owner',roles:{[actorId]:value?'owner':'viewer'}};await f.render({});};
  try{await run({input,save,calls,change,click,settle,receive,permission,render:()=>f.render({}),faults:transport.faults,retireActor:()=>act(()=>{authIdentity.current={phase:'verified',userId:'SIMULATED-B'};statusIdentity.current={userId:'SIMULATED-B'};actor.activate('SIMULATED-B');}),enqueue:request=>transport.recoveryJournal.enqueue({id:'SIMULATED-unresolved',revision:0,type:'rename',payload:{name:'Earlier'},workspaceId:work.id,userId:actorId,...request}),requests:transport.requests,journal:()=>transport.recoveryJournal.list({workspaceId:work.id,userId:actorId}),get current(){return current;},get refreshes(){return refreshes;}});}finally{transport.faults.read=false;transport.faults.write=false;gate.resolve();await act(async()=>Promise.allSettled(jobs));assert.deepEqual(work,before,'original captured workspace is immutable');assert.equal(workRef.current.state.sequence,workRef.current.events.filter(event=>event.type==='edit').reduce((state,event)=>applyAction(state,event),before.state).sequence,'rename changes no DNA beyond explicitly received edits');}
 },{componentExport:'RenameWorkspaceDialog',wrap:Component=>React.createElement(Probe,{Component})}).finally(()=>{transport.restore();actor.retire();});
}
test('actual Rename unchanged-input success preserves captured action and current modal close',()=>fixture(async f=>{
 await f.change('Submitted name');await f.click();assert.deepEqual(f.calls,[{type:'rename',payload:{name:'Submitted name'}}]);assert.equal(f.requests.length,1);assert.equal(f.journal().length,1);assert.equal(f.journal()[0].request.id,f.requests[0].request.id);assert.deepEqual(f.requests[0].request.payload,{name:'Submitted name'});await f.settle();assert.equal(f.current.modal,null);assert.equal(f.refreshes,1);assert.equal(f.journal().length,0);
}));
test('actual Rename disables duplicate submission while its original save is held',()=>fixture(async f=>{
 await f.change('Submitted name');await f.click();assert.equal(f.calls.length,1);assert.equal(f.save().props.disabled,true,'pending Save must not remain enabled');
}));
test('actual Rename retained Save callback cannot dispatch two initial actions while first is held',()=>fixture(async f=>{
 await f.change('Submitted name');const held=f.save().props.onClick;await f.click(held);await f.click(held);assert.equal(f.calls.length,1,'single-use pending admission must precede dispatch');
}));
for(const next of ['Newer draft','Submitted name'])test(`actual Rename old ACK keeps newer ${next==='Submitted name'?'same-value ABA':'text'} open and retained`,()=>fixture(async f=>{
 await f.change('Submitted name');await f.click();await f.change('Intermediate draft');await f.change(next);await f.settle();assert.deepEqual(f.calls,[{type:'rename',payload:{name:'Submitted name'}}]);assert.equal(f.current.newName,next);assert.equal(f.current.modal,'rename','old ACK must not dismiss newer input intent');assert.equal(f.input().props.value,next);
}));

for(const [type,payload] of [['rename',{name:'Collaborator name'}],['edit',{start:0,end:1,sequence:'T'}],['view',{center:2}]])test(`actual current Rename preparation survives harmless ${type} receipt`,()=>fixture(async f=>{
 await f.change('Prepared name');const held=f.save().props.onClick;
 await f.receive(type,payload);assert.equal(f.current.modal,'rename');assert.equal(f.input().props.value,'Prepared name');
 await f.click(held);assert.deepEqual(f.calls,[{type:'rename',payload:{name:'Prepared name'}}]);await f.settle();assert.equal(f.current.modal,null);
}));

test('actual Rename rejects retained Save after current edit permission is revoked',()=>fixture(async f=>{
 await f.change('Prepared');const held=f.save().props.onClick;await f.permission(false);
 assert.equal(f.save().props.disabled,true);assert.equal(f.input().props.readOnly,true);
 await f.click(held);assert.deepEqual(f.calls,[]);assert.deepEqual(f.requests,[]);assert.equal(f.current.newName,'Prepared');
}));
test('actual Rename old actor callback cannot write or dispatch under a new strict field actor',()=>fixture(async f=>{
 await f.change('Actor A draft');const heldSave=f.save().props.onClick,heldChange=f.input().props.onChange;
 await f.retireActor();await act(async()=>{heldChange({target:{value:'Obsolete A'}});});await f.click(heldSave);
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.requests,[]);assert.notEqual(f.current.newName,'Obsolete A');
}));
test('actual unresolved original rename journal blocks fresh initial dispatch without retry',()=>fixture(async f=>{
 await f.change('Prepared');f.enqueue();await f.render({});assert.equal(f.save().props.disabled,true);
 assert.match(f.current.renameDraft.reason,/earlier rename.*unresolved/i);await f.click();
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.requests,[]);assert.equal(f.journal().length,1);
}));
test('actual Rename recovery-read failure withholds Save and retains preparation',()=>fixture(async f=>{
 await f.change('Prepared');f.faults.read=true;await f.render({});assert.equal(f.save().props.disabled,true);
 assert.match(f.current.renameDraft.reason,/recovery status is unavailable/i);await f.click();
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.requests,[]);assert.equal(f.current.newName,'Prepared');
}));
test('actual original journal write failure never sends Rename or reports Saved',()=>fixture(async f=>{
 await f.change('Prepared');f.faults.write=true;await f.click();await f.settle();
 assert.deepEqual(f.calls,[{type:'rename',payload:{name:'Prepared'}}]);assert.deepEqual(f.requests,[]);
 assert.equal(f.current.modal,'rename');assert.equal(f.current.newName,'Prepared');assert.equal(f.current.renameDraft.status,'error');assert.match(f.current.renameDraft.message,/did not finish/i);
}));
test('actual uncertain Rename response preserves original journal and blocks blind resubmission',()=>fixture(async f=>{
 await f.change('Submitted');await f.click();const request=structuredClone(f.requests[0]);await f.settle(new Error('SIMULATED lost response'));
 assert.equal(f.current.modal,'rename');assert.equal(f.current.renameDraft.status,'recovery');assert.equal(f.journal().length,1);assert.equal(f.journal()[0].request.id,request.request.id);
 await f.click();assert.equal(f.calls.length,1);assert.equal(f.requests.length,1);assert.deepEqual(f.requests[0],request);
}));
