import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {useWorkspaceRename} from '../src/use-workspace-rename.js';
import {useModalSession} from '../src/use-modal-session.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

// Actual hook, private field receipts, modal-session controller and dialog run.
// Rename is a controlled held action boundary, not server persistence proof.
async function fixture(run){
 const actor=createVerifiedToolActor('SIMULATED-rename-modal-actor'),owner={},calls=[];
 let current,resolve,reject;
 const held=new Promise((yes,no)=>{resolve=yes;reject=no;});
 function Probe({Component}){
  const [modal,setModal,capture,isCurrent]=useModalSession('SIMULATED-rename-modal-actor','SIMULATED-rename-modal-work');
  const rename=useWorkspaceRename({owner,actorId:'SIMULATED-rename-modal-actor',workspaceId:'SIMULATED-rename-modal-work',currentName:'Original',permission:{enabled:true},isOpen:modal==='rename',isCurrent:()=>true,readPermission:()=>({enabled:true}),readRecovery:()=>[],rename:async name=>{calls.push(name);await held;},refreshList:()=>{},captureModalSession:capture,isCurrentModalSession:isCurrent,onOpen:()=>setModal('rename'),onClose:()=>setModal(null)});
  current={rename,modal};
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
