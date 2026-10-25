import React,{act,useMemo,useLayoutEffect} from 'react';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {useModalSession} from '../../src/use-modal-session.js';
import {useWorkspaceRename} from '../../src/use-workspace-rename.js';
import {useWorkspaceCommands} from '../../src/use-workspace-commands.js';
import {createWorkspaceMenuCommandHandlers} from '../../shared/workspace-menu-commands.js';
import {createVerifiedToolActor} from './verified-tool-actor.js';
import {mountedChrome} from './mounted-workspace-chrome.js';

const source=await readFile(new URL('../../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),app=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const statements=app.body.body.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>['renameSession','renameOwner','renameDraft'].includes(item.id?.name)));
if(statements.length!==3)throw new Error('Expected three actual App rename declarations');
const bind=new Function('env','with(env){return function(){'+statements.map(node=>source.slice(node.start,node.end)).join('\n')+';return renameDraft;};}');
let saveExpression;
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='JSXElement'&&node.openingElement.name?.name==='RenameWorkspaceDialog')saveExpression=node.openingElement.attributes.find(item=>item.name?.name==='onSave')?.value.expression;for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}walk(ast);
if(!saveExpression)throw new Error('Expected actual Rename Save binding');
const saveBinding=new Function('renameDraft','return ('+source.slice(saveExpression.start,saveExpression.end)+');');

// Real App declarations/command route/rename hook/private field/modal hooks and
// full child mount. Action and list reads are controlled boundaries; this is
// modal-lifetime proof, not real HTTP or browser focus/authorization proof.
export async function renameSessionFixture(run){
 const actor=createVerifiedToolActor('u'),calls=[],jobs=[],sessionOwner={phase:'verified',userId:'u'},work={id:'w',owner:'u',roles:{u:'owner'},state:{name:'Original'}},authIdentity={current:sessionOwner},workRef={current:work},statusIdentity={current:{userId:'u'}},committedDraftAcceptance={current:{historyIndex:null}};
 let current,finish;const gate=new Promise(resolve=>{finish=resolve;});
 function Probe({Component}){
  const [modal,writeModal,captureModalSession,isCurrentModalSession,invalidateOwner]=useModalSession('u','w');
  const setModal=value=>{calls.push(['modal',value]);writeModal(value);};let renameDraft;
  const workspaceCommands=useWorkspaceCommands({actorId:'u',workspaceId:'w',sessionToken:sessionOwner,verified:true,context:{canEdit:work.owner==='u'},handlers:createWorkspaceMenuCommandHandlers({onRenameWorkspace:()=>renameDraft.open()}),isCurrent:()=>authIdentity.current===sessionOwner&&sessionOwner.phase==='verified'&&sessionOwner.userId==='u'&&statusIdentity.current?.userId==='u'&&workRef.current?.id==='w'&&committedDraftAcceptance.current?.historyIndex===null});
  renameDraft=bind({useMemo,useWorkspaceRename,authIdentity,user:{id:'u'},work,historyIndex:null,workRef,statusIdentity,committedDraftAcceptance,workspaceCommands,modal,setModal,captureModalSession,isCurrentModalSession,recoveryJournal:{list:()=>[]},action:(type,payload)=>{calls.push([type,payload]);return gate;},refreshList:()=>calls.push(['refresh']),setNotice:()=>{}})();
  useLayoutEffect(()=>{current={renameDraft,save:saveBinding(renameDraft),setModal,invalidateOwner};});
  useLayoutEffect(()=>{workspaceCommands.invoke('workspace.rename');},[]);
  return modal==='rename'?React.createElement(Component,{name:renameDraft.name,onSave:saveBinding(renameDraft),onNameChange:renameDraft.changeName,onClose:renameDraft.close}):null;
 }
 try{return await mountedChrome('WorkspaceCreationDialogs',{},async()=>{
  await act(async()=>{current.renameDraft.changeName({target:{value:'New name'}});});calls.length=0;
  const f={calls,start:async()=>{let pending;await act(async()=>{pending=current.save();pending.catch(()=>{});jobs.push(pending);});return {pending};},setModal:async value=>act(async()=>{current.setModal(value);}),observeOwner:async(userId,workspaceId)=>act(async()=>{current.invalidateOwner(userId,workspaceId);}),finish:async()=>act(async()=>{finish();await Promise.all(jobs);})};
  return await run(f);
 },{componentExport:'RenameWorkspaceDialog',wrap:Component=>React.createElement(Probe,{Component})});}
 finally{finish();await Promise.allSettled(jobs);actor.retire();}
}
