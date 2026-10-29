import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import React,{act,useInsertionEffect,useRef,useState} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createWorkspaceRevisionCommands as buildWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createActionStatus} from '../shared/action-status.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createModalSession} from '../shared/modal-session.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {bindFollowLocalCommands} from '../shared/follow-input-intent.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {createOwnedConflictReferences} from '../src/owned-conflict-references.js';
import {createConflictResolutionAttempts} from '../src/conflict-resolution-attempts.js';
import {useAdvancedEditScope} from '../src/use-advanced-edit-scope.js';
import {initialState,applyAction} from '../shared/model.js';
const {parse}=createRequire(import.meta.url)('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});
const declarations=new Map();let factory,opening,historyWriter,closeRecovery;
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'){if(node.id.type==='Identifier')declarations.set(node.id.name,node);if(node.id.type==='ObjectPattern'&&node.init?.callee?.name==='createWorkspaceRevisionCommands')factory=node;if(node.id.type==='ArrayPattern'&&node.id.elements[0]?.name==='setHistoryIndex')historyWriter=node;}if(node.type==='JSXOpeningElement'&&node.name?.name==='RecoveryConflictDialog')opening=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}}
walk(ast);assert.ok(factory&&opening&&historyWriter);
function findClose(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&node.id?.name==='closeRecoveryDialog')closeRecovery=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(findClose);else if(value&&typeof value==='object')findClose(value);}}
findClose(ast);assert.ok(closeRecovery);
const code=node=>source.slice(node.start,node.end),evaluate=expression=>Function('e','with(e){return ('+expression+');}');
const wrapper=Function('buildWorkspaceRevisionCommands','localCommands','return ('+code(declarations.get('createWorkspaceRevisionCommands').init)+');');
const factoryCall=evaluate(code(factory.init)),boundNames=factory.id.properties.map(property=>property.value.name);
const attributes=new Map(opening.attributes.filter(attribute=>attribute.type==='JSXAttribute'&&attribute.value?.type==='JSXExpressionContainer').map(attribute=>[attribute.name.name,evaluate(code(attribute.value.expression))]));
const scopeFirst=declarations.get('conflictActorEpoch'),scopeLast=declarations.get('conflictReviewScope');
const scopeCode=scopeFirst&&scopeLast?source.slice(source.lastIndexOf('const ',scopeFirst.start),scopeLast.end)+';return conflictReviewScope;':null;
const scopeHook=scopeCode?Function('React','e','const{useSyncExternalStore,useMemo,useRef,useInsertionEffect}=React;with(e){'+scopeCode+'}'):()=>undefined;
const recoveryFirst=declarations.get('recoveryReadSession'),recoveryLast=declarations.get('recoveryDialogOpening');
assert.ok(recoveryFirst&&recoveryLast);
const recoveryCode=source.slice(source.lastIndexOf('const ',recoveryFirst.start),recoveryLast.end)+';'+code(closeRecovery)+';return {closeRecoveryDialog,recoveryReadScope};';
const recoveryHook=Function('React','e','const{useMemo,useRef,useInsertionEffect}=React;with(e){'+recoveryCode+'}');
const historyHook=Function('React','e','const{useState}=React;with(e){return ('+code(historyWriter.init)+')[0];}');
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText({props:node.props}).trim()===label);
async function fixture(run){
 const verified=createVerifiedToolActor('actor'),initial=initialState(),load={id:'load',type:'load',revision:1,userId:'actor',payload:{genome:'custom',chrom:'SIMULATED',start:1000,sequence:'AACCGGTTAACC',source:'SIMULATED'}},conflict={id:'canonical-conflict',status:'open',actor:'actor',parentRevision:0,operationId:'original',payload:{start:0,end:1,sequence:'TT'}},work={id:'work-A',owner:'actor',members:[{id:'actor'}],roles:{actor:'owner'},initial,state:applyAction(initial,load),events:[load],revision:1,conflicts:[conflict]},modalOwner=createModalSession('actor:work-A'),auth={phase:'verified',userId:'actor'};
 const referenceData=new Map(),referenceStorage={getItem:key=>referenceData.get(key)??null,setItem:(key,value)=>referenceData.set(key,value)},referenceStore=createWorkspaceFieldStore({requireActor:true,storage:()=>referenceStorage});referenceStore.activateActor('actor');
 const f={referenceStore,referenceStorage,conflictAttempts:createConflictResolutionAttempts(),work,workRef:{current:work},statusIdentity:{current:{workspaceId:work.id,userId:'actor'}},authIdentity:{current:auth},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},selectionIntent:createSelectionIntent(),scientificTaskOwner:{},modal:'conflicts',modalOwner,verified,calls:[],accepted:[],failures:[],follow:0,commands:null,scope:null,historySetter:null};
 const scene={},sceneRef={current:scene},previous=globalThis.fetch;globalThis.fetch=async(url,options)=>{f.calls.push({url,body:JSON.parse(options.body)});return new Response(JSON.stringify({workspace:f.workRef.current}),{status:200});};
 try{await mountedChrome('RecoveryConflictDialog',{},context=>run({...context,f,button:label=>button(context.env,label)}),{useProps:()=>{
  const [historyIndex,rawSetHistoryIndex]=useState(null),conflictHistoryIntent=useRef({}),advancedScopeControls=useRef(null),user={id:'actor'},state=f.work.state,readOnlyProject=false;
  const base={work:f.work,user,state,historyIndex,readOnlyProject,range:{start:2,end:5},bookmarkName:'',bookmarkNameIntent:{current:0},restorePreview:null,...f,workspaceFieldStore,workspaceHasMember,createSettingsSourceGuard,conflictHistoryIntent,advancedScopeControls,rawSetHistoryIndex,surfaceSession:f.authIdentity.current,surfaceActor:user.id,surfaceWorkspace:f.work.id,surfaceGeneration:f.loadGeneration.current,captureModalSession:modalOwner.capture,isCurrentModalSession:modalOwner.isCurrent,committedSceneCardLifetime:sceneRef,sceneCardLifetime:scene,retainedUndo:{},publicationOwner:undefined,followingRef:{current:null},queue:{},accept:value=>f.accepted.push(value),action:()=>assert.fail('conflict uses original resolve route'),setNotice:()=>{},fail:reason=>f.failures.push(reason),setPlaying:()=>{},setModal:next=>{modalOwner.intent();f.modal=next;},setRestorePreview:()=>{},setBookmarkName:()=>{}};
  base.authPhase='verified';base.declaredSourceVersion=declaredSourceVersion;
  useInsertionEffect(()=>{f.committedDraftAcceptance.current={historyIndex};});
  advancedScopeControls.current=useAdvancedEditScope({owner:scene,work:f.work,actorId:user.id,authSession:f.authIdentity.current,generation:f.loadGeneration.current,historyIndex,selectionIntent:f.selectionIntent,open:false,writeOpen:()=>{},readCurrent:()=>null});
  const setHistoryIndex=historyHook(React,base);f.historySetter=setHistoryIndex;base.setHistoryIndex=setHistoryIndex;
  base.canDispatchWorkspaceRecovery=()=>{const current=f.workRef.current,actor=f.statusIdentity.current?.userId;return !!current&&!!actor&&f.committedDraftAcceptance.current?.historyIndex===null&&f.navigationPreviewRef.current?.workspaceId!==current.id&&(current.owner===actor||current.roles?.[actor]!=='viewer');};
  f.scope=scopeHook(React,base);base.conflictReviewScope=f.scope;const capturedScope=f.scope;base.conflictReferences=React.useMemo(()=>createOwnedConflictReferences({store:f.referenceStore,workspaceId:f.work.id,userId:'actor',isCurrent:()=>capturedScope.isCurrent(capturedScope.owner),storage:()=>f.referenceStorage}),[capturedScope.owner]);
  const recovery=recoveryHook(React,base);base.closeRecoveryDialog=recovery.closeRecoveryDialog;f.closeRecoveryDialog=recovery.closeRecoveryDialog;
  const make=wrapper(buildWorkspaceRevisionCommands,(commands,names)=>bindFollowLocalCommands(commands,names,()=>{f.follow++;}));base.createWorkspaceRevisionCommands=make;f.commands=factoryCall(base);for(const name of boundNames)base[name]=f.commands[name];
  const actual={};for(const name of ['onResolve','onPrepareConflict','onConfirmConflict','reviewScope','readConflictAttempt','subscribeConflictAttempts','conflictAttemptsSnapshot','onReadConflictStatus','conflictReferences','readOnly','onClose'])if(attributes.has(name))actual[name]=attributes.get(name)(base);
  return {store:createActionStatus(()=>({workspaceId:work.id,userId:'actor'})),identity:{workspaceId:work.id,userId:'actor'},readLocalEntries:()=>[],conflicts:f.work.conflicts,range:base.range,events:f.work.events,...actual};
 }});}finally{globalThis.fetch=previous;verified.retire();}
}
test('actual App factory and literal pair prepare0POST then Confirm original conflict route once',()=>fixture(async({f,button})=>{
 assert.equal(button('Apply proposal to selected interval').props.disabled,false);await act(async()=>button('Apply proposal to selected interval').props.onClick());assert.equal(f.calls.length,0);assert.equal(f.follow,0);assert.ok(button('Confirm reviewed application'));await act(async()=>button('Confirm reviewed application').props.onClick());assert.deepEqual(f.calls,[{url:'/api/workspaces/work-A/conflicts/canonical-conflict/resolve',body:{revision:1,resolution:'apply-reviewed',payload:{start:2,end:5,sequence:'TT'}}}]);assert.equal(f.follow,1);
}));
test('actual App Keep current preserves original endpoint and follow-taking-control boundary',()=>fixture(async({f,button})=>{await act(async()=>button('Keep current DNA').props.onClick());assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.resolution,'keep-current');assert.equal(f.follow,1);}));
test('actual App scope survives same-HEAD clone but strict head and preReact history ABA retire old confirmation',()=>fixture(async({f,button,render})=>{
 await act(async()=>button('Apply proposal to selected interval').props.onClick());assert.ok(button('Confirm reviewed application'));const old=button('Confirm reviewed application').props.onClick,owner=f.scope.owner;
 f.work=structuredClone(f.work);f.workRef.current=f.work;await render({});assert.equal(f.scope.owner,owner);assert.ok(button('Confirm reviewed application'));
 await act(async()=>{f.historySetter(1);f.historySetter(null);old();});assert.equal(f.calls.length,0);assert.notEqual(f.scope.owner,owner);
 await act(async()=>button('Apply proposal to selected interval').props.onClick());const head=button('Confirm reviewed application').props.onClick;f.workRef.current={...f.work,revision:2};await act(async()=>head());assert.equal(f.calls.length,0);
}));

test('actual App captured confirmation refuses strict actor retirement, modal ABA, selection intent and member revocation',async()=>{
 for(const change of [f=>{f.verified.retire();},f=>{f.modalOwner.intent();f.modalOwner.intent();},f=>{f.selectionIntent.invalidate();},f=>{f.workRef.current={...f.work,members:[]};},f=>{f.authIdentity.current={phase:'verified',userId:'actor'};},f=>{f.loadGeneration.current++;}])await fixture(async({f,button})=>{
  await act(async()=>button('Apply proposal to selected interval').props.onClick());const confirm=button('Confirm reviewed application').props.onClick;
  change(f);await act(async()=>confirm());assert.equal(f.calls.length,0);assert.equal(f.follow,0);
 });
});

test('actual App READ scope retains member inspection while viewer/history cannot issue',()=>fixture(async({f,render})=>{f.work.owner='other';f.work.roles.actor='viewer';assert.equal(f.scope.isCurrent(f.scope.owner),false);assert.equal(f.scope.isReadCurrent(f.scope.owner),true);assert.equal(f.commands.preparePreservedConflict(f.work.conflicts[0],{isReviewCurrent:()=>true}).prepared,false);await act(async()=>f.historySetter(1));assert.equal(f.scope.isCurrent(f.scope.owner),false);assert.equal(f.scope.isReadCurrent(f.scope.owner),true);assert.equal(f.calls.length,0);f.authIdentity.current={phase:'verified',userId:'actor'};assert.equal(f.scope.isReadCurrent(f.scope.owner),false);}));

test('actual guarded recovery Close uses original current read scope and refuses retired session/load/modal callbacks',async()=>{
 await fixture(async({f})=>{await act(async()=>f.closeRecoveryDialog());assert.equal(f.modal,null);assert.equal(f.calls.length,0);});
 for(const retire of [f=>{f.authIdentity.current={phase:'verified',userId:'actor'};},f=>{f.loadGeneration.current++;},f=>{f.modalOwner.intent();}])await fixture(async({f})=>{const close=f.closeRecoveryDialog;retire(f);await act(async()=>close());assert.equal(f.modal,'conflicts');assert.equal(f.calls.length,0);});
});
