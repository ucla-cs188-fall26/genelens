import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {workspaceHasMember} from '../shared/workspace-membership.js';
import {createModalSession} from '../shared/modal-session.js';
import {dispatchWorkspaceCommand,resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let scope,dialog,scene,viewerBridge;const callbacks=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='hintsScope')scope=node;if(node.type==='FunctionDeclaration'&&['invokeHintCommand','closeNavigationHints','dismissNavigationHints'].includes(node.id?.name))callbacks.push(node);if(node.type==='JSXOpeningElement'&&node.name?.name==='NavigationHintsDialog')dialog=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
visit(ast);assert.ok(scope&&dialog);assert.equal(callbacks.length,3);
function findScene(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name?.name==='GenomeScene')scene=node;if(node.type==='VariableDeclarator'&&node.id?.name==='viewerNavigation')viewerBridge=node.init.arguments[0];for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(findScene);else if(value&&typeof value==='object')findScene(value);}}findScene(ast);
const props=dialog.attributes.map(item=>JSON.stringify(item.name.name)+':('+source.slice(item.value.expression.start,item.value.expression.end)+')').join(',');
const bind=Function('env','with(env){const hintsScope='+source.slice(scope.init.start,scope.init.end)+';'+callbacks.map(node=>source.slice(node.start,node.end)).join('\n')+';return {'+props+'};}');
function fixture(){
 const session={phase:'verified',userId:'actor'},work={id:'source',owner:'actor',members:['actor'],state:{genome:'custom',chrom:'chr',start:0,sequence:'ACGT',reference:'ACGT',sequenceRevision:{id:'source-rev'}},events:[],revision:0},modal=createModalSession('source'),opening=modal.capture(),owner={},calls=[],commandOwner={};
 const env={interactionMode:'highlight',readOnlyProject:false,historyIndex:null,sceneLevel:'sequence',hintsOpening:opening,hintsOwner:owner,committedHintsOwner:{current:owner},authIdentity:{current:session},commandSession:session,commandActor:'actor',workRef:{current:work},workspaceHasMember,settingsSourceGuard:createSettingsSourceGuard(work),isCurrentModalSession:token=>modal.isCurrent(token),isCommandOwnerCurrent:()=>env.authIdentity.current.phase==='verified'&&env.workRef.current.id==='source',setModal:value=>{calls.push(['modal',value]);modal.intent();},setHintOpen:value=>calls.push(['hints',value]),setNotice:value=>calls.push(['notice',value]),localStorage:{setItem:(key,value)=>calls.push(['storage',key,value])}};
 const context={ownerToken:commandOwner,canEdit:true},handlers={'view.head-on':()=>calls.push(['reset'])};
 env.workspaceCommands={readCommand:id=>resolveWorkspaceCommand(id,context,handlers),invoke:id=>dispatchWorkspaceCommand(id,{readContext:()=>context,readHandlers:()=>handlers,expectedOwner:commandOwner})};
 env.highlightPlacement='drag';env.navigationPreferences={profile:'mouse',direction:'system'};
 return {env,modal,calls};
}
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
test('actual replay hints preserve the original explicit local scene navigation callback',async()=>{
 const f=fixture();f.env.historyIndex=7;f.env.readOnlyProject=true;let replay=null;
 const enabled=viewerBridge.properties.find(item=>item.key.name==='enabled').value;assert.equal(Function('work','authPhase','graphicsLost','busy','navigationPreview','historyIndex','return ('+source.slice(enabled.start,enabled.end)+');')({},'verified',false,false,null,7),true,'actual wheel/arrow bridge does not impose a replay prohibition');assert.equal(viewerBridge.properties.find(item=>item.key.name==='applyView').value.name,'pinchView','the original replay-local view factory remains the apply delegate');
 const expression=scene.attributes.find(item=>item.name?.name==='onNavigate').value.expression,environment={historyIndex:7,work:{id:'source'},workRef:f.env.workRef,user:{id:'actor'},statusIdentity:{current:{userId:'actor'}},committedDraftAcceptance:{current:{historyIndex:7}},inspectionDocument:f.env.workRef.current.state,chromosomes:[],shownView:{center:2,span:72},setReplayView:update=>{replay=update(replay);},updateView(){assert.fail('replay must not enter shared live view update');}};
 const navigate=Function('env','with(env){return ('+source.slice(expression.start,expression.end)+');}')(environment);
 await mountedChrome('NavigationHintsDialog',{},({env})=>{const shown=chromeText(env.nativeNodes().find(node=>node.props['aria-label']==='Schematic genome workspace guidance'));assert.match(shown,/local camera orbit\/pan/);assert.match(shown,/Frame\/Focus/);navigate(2,12);assert.deepEqual(replay,{center:2,span:12,sceneLevel:'sequence',geneView:false,camera:null});assert.deepEqual(f.calls,[]);const accepted=replay;f.env.workRef.current={...f.env.workRef.current,id:'replacement'};navigate(3,72);assert.equal(replay,accepted,'old explicit replay route still rejects a replaced workspace');},{useProps:()=>bind(f.env)});
});
test('actual App passes current click placement and navigation profile into existing hints',async()=>{
 const f=fixture();f.env.highlightPlacement='clicks';f.env.navigationPreferences={profile:'trackpad',direction:'reverse'};
 await mountedChrome('NavigationHintsDialog',{},({env})=>{const shown=chromeText(env.nativeNodes().find(node=>node.props['aria-label']==='Schematic genome workspace guidance'));assert.match(shown,/Save highlight/);assert.match(shown,/Two-finger scroll pans the view; pinch zooms/);assert.match(shown,/scroll direction reversed/);assert.doesNotMatch(shown,/Release to submit/);assert.deepEqual(f.calls,[]);},{useProps:()=>bind(f.env)});
});
test('actual App hint props and callback close the owned hint before invoking the original command',async()=>{
 const f=fixture();await mountedChrome('NavigationHintsDialog',{},async({env})=>{
  assert.match(chromeText(env.nativeNodes().find(node=>node.props['aria-label']==='Schematic genome workspace guidance')),/Highlight interval/);
  await act(async()=>button(env,'Reset to head-on view').props.onClick());assert.deepEqual(f.calls,[['modal',null],['reset']]);
 },{useProps:()=>bind(f.env)});
});
for(const change of ['session','modal','membership','source','owner'])test('actual App stale '+change+' hint cannot close a newer surface or issue its command',async()=>{
 const f=fixture();await mountedChrome('NavigationHintsDialog',{},async({env})=>{
  const old=button(env,'Reset to head-on view');if(change==='session')f.env.authIdentity.current={...f.env.commandSession};if(change==='modal')f.modal.intent();if(change==='membership'){f.env.workRef.current.owner='other';f.env.workRef.current.members=[];}if(change==='source')f.env.workRef.current.state={...f.env.workRef.current.state,sequence:'TTTT'};if(change==='owner')f.env.committedHintsOwner.current={};
  await act(async()=>old.props.onClick());assert.deepEqual(f.calls,[]);
 },{useProps:()=>bind(f.env)});
});
test('actual App availability-reader reentry cannot dismiss hints under a replacement opening',async()=>{
 const f=fixture();await mountedChrome('NavigationHintsDialog',{},async({env})=>{
  const read=f.env.workspaceCommands.readCommand;f.env.workspaceCommands.readCommand=id=>{const value=read(id);f.modal.intent();return value;};
  await act(async()=>button(env,'Reset to head-on view').props.onClick());assert.deepEqual(f.calls,[]);
 },{useProps:()=>bind(f.env)});
});
