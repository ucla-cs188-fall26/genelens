import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {useRecoveryCenterSnapshot} from '../src/use-recovery-center-snapshot.js';
import {workspaceFieldStore} from '../src/workspace-field-owner.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {createModalSession} from '../shared/modal-session.js';
import {initialState,applyAction} from '../shared/model.js';
import {makeSketchPreparation} from '../shared/sketch-preparation-draft.js';
import {tools} from '../shared/examples.js';
import {researchProjects} from '../shared/research-examples.js';
import {resolveWorkspaceCommand,dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let scope,provider,dialog;const callbacks=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='recoveryReadScope')scope=node;if(node.type==='JSXOpeningElement'&&node.name?.name==='RecoveryOverviewProvider')provider=node;if(node.type==='JSXOpeningElement'&&node.name?.name==='RecoveryConflictDialog')dialog=node;if(node.type==='FunctionDeclaration'&&['recoveryItemHandoffCurrent','recoveryPreparationCommand','readRecoveryItemAction','openRecoveryPreparation','inspectRecoveryCopy','closeRecoveryDialog'].includes(node.id?.name))callbacks.push(node);for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
visit(ast);assert.ok(scope&&provider&&dialog);assert.equal(callbacks.length,6);
const expression=(node,name)=>node.attributes.find(item=>item.name?.name===name)?.value?.expression;
assert.equal(expression(provider,'scope')?.name,'recoveryReadScope');assert.equal(expression(provider,'savedCopy')?.name,'savedRegionOriginal');assert.equal(expression(provider,'readCurrentWork')?.body?.object?.name,'workRef');
for(const [prop,name]of [['onOpenPreparation','openRecoveryPreparation'],['onInspectCopy','inspectRecoveryCopy'],['onClose','closeRecoveryDialog'],['readItemAction','readRecoveryItemAction']])assert.equal(expression(dialog,prop)?.name,name);
const bind=Function('env','with(env){const recoveryReadScope='+source.slice(scope.init.start,scope.init.end)+';'+callbacks.map(node=>source.slice(node.start,node.end)).join('\n')+';return {scope:recoveryReadScope,readAction:readRecoveryItemAction,onAction:openRecoveryPreparation,close:closeRecoveryDialog};}');
let serial=0;
async function fixture(run,{viewer=false,replay=false,toolDraft=false,toolPanel='optimization',toolKind='motif',toolField='input'}={}){
 const identity={userId:'app-recovery-actor',workspaceId:'app-recovery-'+(++serial)},actor=createVerifiedToolActor(identity.userId),prior=globalThis.localStorage,values=new Map();globalThis.localStorage={get length(){return values.size;},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
 const load={id:'load',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:1000,sequence:'AACCGGTT',source:'SIMULATED'}},state=applyAction(initialState(),load),work={id:identity.workspaceId,owner:viewer?'other':identity.userId,members:[identity.userId],roles:{[identity.userId]:viewer?'viewer':'owner'},revision:1,events:[load],state,conflicts:[]},session={phase:'verified',userId:identity.userId},modal=createModalSession(work.id),owner={},calls=[],historyIndex=replay?0:null;
 const env={authPhase:'verified',authIdentity:{current:session},recoveryReadSession:session,recoveryReadActor:identity.userId,recoveryReadWorkspace:work.id,recoveryReadGeneration:3,recoveryReadOwner:owner,committedRecoveryReadOwner:{current:owner},statusIdentity:{current:{userId:identity.userId}},workRef:{current:work},workspaceHasMember,loadGeneration:{current:3},committedDraftAcceptance:{current:{historyIndex}},historyIndex,recoveryReadSourceGuard:createSettingsSourceGuard(work),recoveryDialogOpening:modal.capture(),isCurrentModalSession:token=>modal.isCurrent(token),setModal:value=>{calls.push(['modal',value]);modal.intent();},setPropertiesOpen:value=>calls.push(['inspector',value]),ordinarySurfaces:{activate:()=>true}};
 env.tools=tools;env.researchProjects=researchProjects;env.readOnlyProject=viewer;
 const commandOwner={},context={ownerToken:commandOwner,canEdit:!viewer&&!replay},handlers={'annotate.draw':()=>calls.push(['draw']),'design.motif':()=>calls.push(['motif']),'research.rare':()=>calls.push(['rare']),'protein.predict':()=>calls.push(['predict']),'models.train':()=>calls.push(['train']),'models.pretrained':()=>calls.push(['pretrained']),'models.generate':()=>calls.push(['generate'])};env.workspaceCommands={readCommand:id=>resolveWorkspaceCommand(id,context,handlers),invoke:id=>dispatchWorkspaceCommand(id,{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:commandOwner})};
 const originalPanel=['alphafold','training'].includes(toolPanel)?toolPanel:toolPanel+':tool:'+toolKind;
 const field=toolDraft?workspaceFieldStore.acquire(work.id,originalPanel,toolField,'default'):workspaceFieldStore.acquire(JSON.stringify([identity.userId,work.id]),'sketch-preparation:numeric-points','input',null),draft={draftId:'retained',generation:0,text:'1,2\n3,4',baseline:{genome:state.genome,chrom:state.chrom,start:state.start,sequenceRevisionId:state.sequenceRevision.id,sourceVersion:null,range:{start:1,end:3},strand:'+',color:'#123456',shape:'pen'}};
 if(toolDraft)workspaceFieldStore.setUserWithReceipt(field,'{"sequence":"unclosed original');else workspaceFieldStore.set(field,makeSketchPreparation(identity,'numeric-points',draft,[]));
 const copy=createSavedRegionCopyOriginal({store:workspaceFieldStore,actor:identity.userId,workspaceId:work.id});let overview;
 try{await mountedChrome('RecoveryGroupNavigation',{},async f=>{await run({...f,app:env,identity,work,state,calls,field,modal,get overview(){return overview;}});},{useProps:()=>{const actual=bind(env);overview=useRecoveryCenterSnapshot({identity,scope:actual.scope,events:work.events,conflicts:work.conflicts,savedCopy:copy,readCurrentWork:()=>env.workRef.current});return {overview,readAction:actual.readAction,onAction:actual.onAction};}});}finally{actor.retire();if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior;}
}
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
const showDraft=async f=>act(async()=>button(f.env,'Retained drafts: 1').props.onClick());
test('actual App READscope and original command handoff open the retained preparation only after explicit review',()=>fixture(async f=>{
 await showDraft(f);assert.deepEqual(f.calls,[]);await act(async()=>button(f.env,'Open retained preparation').props.onClick());assert.deepEqual(f.calls,[['modal',null],['draw']]);assert.equal(f.work.state.sequence,'AACCGGTT');
}));
for(const [label,options]of [['viewer',{viewer:true}],['replay',{replay:true}]])test('actual App '+label+' keeps private inspection but uses the original disabled preparation predicate',()=>fixture(async f=>{
 assert.equal(f.overview.snapshot.groups.retainedDrafts.count,1);await showDraft(f);const open=button(f.env,'Open retained preparation');assert.equal(open.props.disabled,true);assert.ok(open.props['aria-describedby']);await act(async()=>open.props.onClick());assert.deepEqual(f.calls,[]);
},options));
for(const change of ['session','load','history','membership','source'])test('actual App '+change+' retirement refuses a captured preparation handoff before React',()=>fixture(async f=>{
 await showDraft(f);const open=button(f.env,'Open retained preparation');
 if(change==='session')f.app.authIdentity.current={...f.app.recoveryReadSession};if(change==='load')f.app.loadGeneration.current++;if(change==='history')f.app.committedDraftAcceptance.current={historyIndex:0};if(change==='membership'){f.work.owner='other';f.work.members=[];f.work.roles={};}if(change==='source')f.work.state={...f.work.state,sequence:'TTTTTTTT'};
 await act(async()=>open.props.onClick());assert.deepEqual(f.calls,[]);
}));
test('actual private field ABA retires its original group action even when raw preparation returns to the same value',()=>fixture(async f=>{
 await showDraft(f);const open=button(f.env,'Open retained preparation'),original=workspaceFieldStore.value(f.field);
 await act(async()=>{workspaceFieldStore.set(f.field,null);workspaceFieldStore.set(f.field,original);open.props.onClick();});assert.deepEqual(f.calls,[]);
}));

test('actual App opens original retained optimizer input via existing exact tool command without submission or replacement',()=>fixture(async f=>{
 await showDraft(f);const original=workspaceFieldStore.value(f.field),row=f.overview.snapshot.groups.retainedDrafts.items[0];assert.equal(row.kind,'tool-input');assert.equal(f.overview.exportToolInput(row.original.token).status,'ready');
 await act(async()=>button(f.env,'Open retained tool input').props.onClick());assert.deepEqual(f.calls,[['modal',null],['motif']]);assert.equal(workspaceFieldStore.value(f.field),original);assert.equal(f.work.state.sequence,'AACCGGTT');
},{toolDraft:true}));
for(const [label,options]of [['viewer',{viewer:true}],['replay',{replay:true}]])test('actual App '+label+' does not open a historical tool while claiming to show a live retained input',()=>fixture(async f=>{
 await showDraft(f);const open=button(f.env,'Open retained tool input');assert.equal(open.props.disabled,true);assert.ok(open.props['aria-describedby']);await act(async()=>open.props.onClick());assert.deepEqual(f.calls,[]);assert.equal(f.overview.exportToolInput(f.overview.snapshot.groups.retainedDrafts.items[0].original.token).status,'ready');
},{toolDraft:true,...options}));
test('current tool input notification updates the shared inventory and retires an old exact handoff on ABA',()=>fixture(async f=>{
 await showDraft(f);const open=button(f.env,'Open retained tool input'),raw=workspaceFieldStore.value(f.field);
 await act(async()=>{workspaceFieldStore.setUserWithReceipt(f.field,'changed');workspaceFieldStore.setUserWithReceipt(f.field,raw);open.props.onClick();});assert.deepEqual(f.calls,[]);assert.equal(f.overview.snapshot.groups.retainedDrafts.count,1);assert.equal(f.overview.snapshot.groups.retainedDrafts.items[0].status,'user-edit');
},{toolDraft:true}));
test('actual App routes a retained Research input through its original family command, without replacing input or running',()=>fixture(async f=>{
 await showDraft(f);const original=workspaceFieldStore.value(f.field),row=f.overview.snapshot.groups.retainedDrafts.items[0];assert.equal(row.original.panel,'research');assert.equal(row.original.tool,'rare');await act(async()=>button(f.env,'Open retained tool input').props.onClick());assert.deepEqual(f.calls,[['modal',null],['rare']]);assert.equal(workspaceFieldStore.value(f.field),original);
},{toolDraft:true,toolPanel:'research',toolKind:'rare'}));
for(const [panel,task,field]of [['alphafold','predict','sequence'],['training','train','config'],['training','pretrained','pretrainedPrompt'],['training','generate','functionText']])test('actual App routes retained '+panel+' '+field+' through its exact original task',()=>fixture(async f=>{
 await showDraft(f);const original=workspaceFieldStore.value(f.field),row=f.overview.snapshot.groups.retainedDrafts.items[0];assert.equal(row.original.panel,panel);assert.equal(row.original.field,field);await act(async()=>button(f.env,'Open retained tool input').props.onClick());assert.deepEqual(f.calls,[['modal',null],[task]]);assert.equal(workspaceFieldStore.value(f.field),original);assert.equal(f.work.state.sequence,'AACCGGTT');
},{toolDraft:true,toolPanel:panel,toolKind:task,toolField:field}));

