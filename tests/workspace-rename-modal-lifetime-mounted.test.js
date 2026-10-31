import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {useWorkspaceRename} from '../src/use-workspace-rename.js';
import {useModalSession} from '../src/use-modal-session.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
const appSource=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),app=parse(appSource,{sourceType:'module',plugins:['jsx']});
let choice;
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id?.name==='changeWorkspace')choice=node;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}walk(app);
assert.ok(choice);
const compileChoice=new Function('env','with(env){return ('+appSource.slice(choice.start,choice.end)+');}');

// Actual hook, private field receipts, modal-session controller and dialog run.
// Rename is a controlled held action boundary, not server persistence proof.
async function fixture(run){
 const actor=createVerifiedToolActor('SIMULATED-rename-modal-actor'),owner={},calls=[];
 let current,resolve,reject;
 const held=new Promise((yes,no)=>{resolve=yes;reject=no;});
 function Probe({Component}){
  const [modal,setModal,capture,isCurrent,invalidateModalOwner]=useModalSession('SIMULATED-rename-modal-actor','SIMULATED-rename-modal-work');
  const rename=useWorkspaceRename({owner,actorId:'SIMULATED-rename-modal-actor',workspaceId:'SIMULATED-rename-modal-work',currentName:'Original',permission:{enabled:true},isOpen:modal==='rename',isCurrent:()=>true,readPermission:()=>({enabled:true}),readRecovery:()=>[],rename:async name=>{calls.push(name);await held;},refreshList:()=>{},captureModalSession:capture,isCurrentModalSession:isCurrent,onOpen:()=>setModal('rename'),onClose:()=>setModal(null)});
  current={rename,modal,capture,isCurrent,choose:compileChoice({user:{id:'SIMULATED-rename-modal-actor'},authIdentity:{current:{phase:'verified',userId:'SIMULATED-rename-modal-actor'}},statusIdentity:{current:{userId:'SIMULATED-rename-modal-actor'}},workRef:{current:{id:'SIMULATED-rename-modal-work'}},loadGeneration:{current:1},setPlaying(){},setModal,invalidateModalOwner,readSavedWorkspace:async()=>({status:'ready'})})};
  return modal==='rename'?React.createElement(Component,{name:rename.name,onName:rename.changeName,onSave:rename.save,onClose:rename.close,pending:rename.pending,disabled:rename.disabled,message:rename.message}):null;
 }
 try{return await mountedChrome('WorkspaceCreationDialogs',{},async()=>run({get current(){return current;},calls,open:()=>act(async()=>{current.rename.open();}),close:()=>act(async()=>{current.rename.close();}),change:text=>act(async()=>{current.rename.changeName({target:{value:text}});}),save:()=>{let job;return act(async()=>{job=current.rename.save();job.catch(()=>{});}).then(()=>job);},start:async()=>{let job;await act(async()=>{job=current.rename.save();job.catch(()=>{});});return {job};},settle:async(error)=>{await act(async()=>{if(error)reject(error);else resolve();await held.catch(()=>{});});}}),{componentExport:'RenameWorkspaceDialog',wrap:Component=>React.createElement(Probe,{Component})});}
 finally{resolve();actor.retire();}
}

for(const failure of [false,true])test(`actual rename ${failure?'failure':'success'} ACK cannot publish into Close/reopen modal`,()=>fixture(async f=>{
 await f.open();await f.change('Submitted');const {job}=await f.start();assert.deepEqual(f.calls,['Submitted']);
 await f.close();await f.open();assert.equal(f.current.modal,'rename');assert.equal(f.current.rename.pending,true);
 await f.settle(failure?new Error('SIMULATED rejection'):null);await job;
 assert.equal(f.current.modal,'rename','old outcome must not close the new opening');
 assert.equal(f.current.rename.status,'idle','old outcome must not attach its phase to the new opening');
 assert.equal(f.current.rename.message,'','old outcome must not attach its message to the new opening');
}));

test('actual canonical same-workspace choice retires existing rename modal intent before saved read',()=>fixture(async f=>{
 await f.open();await f.change('Prepared');const ticket=f.current.capture(),heldSave=f.current.rename.save;
 await act(async()=>{await f.current.choose({target:{value:'SIMULATED-rename-modal-work'}});});
 assert.equal(f.current.isCurrent(ticket),false,'explicit same-ID workspace choice must rotate the existing modal session');
 await act(async()=>{await heldSave();});assert.deepEqual(f.calls,[],'retired Save must not submit');
}));

for(const action of ['close','changeName'])test(`retained old ${action} cannot act on a reopened rename dialog`,()=>fixture(async f=>{
 await f.open();await f.change('Retained draft');const old=f.current.rename[action];
 await f.close();await f.open();
 await act(async()=>{old({target:{value:'Obsolete write'}});});
 assert.equal(f.current.modal,'rename','old Close must not dismiss the new opening');
 assert.equal(f.current.rename.name,'Retained draft','old change handler must not write the new opening');
}));

test('current pending rename remains editable and closable without canceling its accepted action',()=>fixture(async f=>{
 await f.open();await f.change('Submitted');const {job}=await f.start();
 await f.change('Newer draft');assert.equal(f.current.rename.name,'Newer draft');assert.equal(f.current.rename.pending,true);
 await f.close();assert.equal(f.current.modal,null);assert.deepEqual(f.calls,['Submitted']);
 await f.settle();await job;assert.equal(f.current.modal,null);assert.equal(f.current.rename.name,'Newer draft');
}));

test('current unchanged opening closes after accepted action while retaining exact submitted text',()=>fixture(async f=>{
 await f.open();await f.change('Submitted');const {job}=await f.start();await f.settle();await job;
 assert.deepEqual(f.calls,['Submitted']);assert.equal(f.current.modal,null);assert.equal(f.current.rename.name,'Submitted');
}));
