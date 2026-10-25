import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef,useState,useLayoutEffect,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {useWorkspaceActivityCancellation} from '../src/use-workspace-activity-cancellation.js';
import {useProfileSettingsCatalog} from '../src/use-profile-settings-catalog.js';
import {useOverlaySettingsCatalog} from '../src/use-overlay-settings-catalog.js';
import {OVERLAY_SETTINGS_HANDLER,currentOverlayTarget} from '../shared/overlay-settings.js';
import {useWorkspaceEvidenceScaleSettings} from '../src/use-workspace-evidence-scale-settings.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';
import {initialState,replay} from '../shared/model.js';
import {PROFILE_SETTINGS_HANDLER,verifiedProfileTarget} from '../shared/profile-settings.js';
import {useWorkspaceSurfaces} from '../src/use-workspace-surfaces.js';
import {assertLocalPresentationIdle} from '../src/use-layout-preferences.js';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {createModalSession} from '../shared/modal-session.js';
import {workspaceSettingsDestinations} from '../shared/workspace-settings-destinations.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),{parse}=createRequire(import.meta.url)('@babel/parser'),nodes=[];
function visit(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
visit(parse(source,{sourceType:'module',plugins:['jsx']}));
const declaration=name=>{const matches=nodes.filter(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name===name||item.id.type==='ArrayPattern'&&item.id.elements.some(part=>part?.name===name)));assert.equal(matches.length,1);return matches[0];};
const start=declaration('commandGeneration').start,end=declaration('boundMenuCommands').end;assert.ok(start>0&&end>start);
const body=['inspectionDocument','scientificDestinationEpoch','scientificTaskOwner','historyPresentationOwner','historyPresentation','shownPanel','toolOpen','surfaceSession','historyFilterOwner','historyFilterModal','historyFilterOpening','surfaceFocusOwner','surfaceFocusGuard','ordinarySurfaces','collectionVisible','setMenuOpen','setPropertiesOpen','setAutomationOpen'].map(name=>{const node=declaration(name);return source.slice(node.start,node.end);}).join('\n')+'\n'+source.slice(start,end),ids=['models.pretrained','models.train','models.generate','protein.existing','protein.similarity','protein.predict'];
const menuObject=declaration('menuCallbacks').declarations[0].init,sceneCallbacks=Object.fromEntries(['onSceneControls','onWorkspaceStatus'].map(key=>{const property=menuObject.properties.find(item=>item.key?.name===key);assert.ok(property,key);return [key,source.slice(property.value.start,property.value.end)];}));
const drawer=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='ScientificToolDrawer'),closeNode=drawer.attributes.find(item=>item.name?.name==='onClose').value.expression,closeSource=source.slice(closeNode.start,closeNode.end);
const settingsDialog=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='LayoutArrangementDialog'),settingsCloseNode=settingsDialog.attributes.find(item=>item.name?.name==='onClose').value.expression,settingsCloseSource=source.slice(settingsCloseNode.start,settingsCloseNode.end);
async function mounted(run,{historical=false,savedPanel='explore'}={}){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let current;
 const calls=[],environment={useRef,useState,useLayoutEffect,useWorkspaceCommands,useWorkspaceSurfaces,runLocalPresentation:callback=>{assertLocalPresentationIdle();return callback();},createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands,menuCallbacks:{},tools:[],researchProjects:[],user:{id:'actor-A'},work:{id:'workspace-A',owner:'actor-A'},workRef:{current:{id:'workspace-A'}},statusIdentity:{current:{userId:'actor-A'}},loadGeneration:{current:4},committedDraftAcceptance:{current:{historyIndex:historical?3:null}},historyIndex:historical?3:null,authIdentity:{current:{phase:'verified',userId:'actor-A'}},authPhase:'verified',readOnlyProject:historical,navigationPreview:null,busy:false,modal:'commands',setModal:value=>calls.push(['modal',value]),setPanel:value=>calls.push(['panel',value]),setMenuOpen:value=>calls.push(['menu',value]),setContextMenu:value=>calls.push(['context',value]),setNotice:value=>calls.push(['notice',value]),setDockOpen:value=>calls.push(['dock',value]),setAuthMode:value=>calls.push(['auth',value]),setCommandDesignKind:()=>{throw Error('unrelated scientific form change');},setCommandResearchKind:()=>{throw Error('unrelated scientific form change');},activatePanel:()=>{throw Error('generic panel activation would leave historical replay');},share:()=>{throw Error('no sharing from task focus');},capture:value=>{current=value;}};
 const modalScope=createModalSession('SIMULATED-App-settings');Object.assign(environment,{captureModalSession:()=>modalScope.capture(),isCurrentModalSession:ticket=>modalScope.isCurrent(ticket)});
 Object.assign(environment,{useMemo,useProfileSettingsCatalog,PROFILE_SETTINGS_HANDLER,verifiedProfileTarget,createSettingsSourceGuard,declaredSourceVersion,workspaceSettingsDestinations,setAutomationOpenRaw:value=>{environment.automationOpen=value;calls.push(['automatic',value]);},setPresentation:patch=>{for(const [key,value]of Object.entries(patch)){environment[key]=value;calls.push([key==='menuOpen'?'menu':'properties',value]);}},panel:'explore',state:{view:{panel:savedPanel}},layout:'studio',interactionMode:'orbit',dockOpen:false,propertiesOpen:false,menuOpen:false,activeStrand:'+',shownView:{theme:'dark',reducedMotion:false},automationOpen:false,action:async(...args)=>calls.push(['action',...args])});
 Object.assign(environment,{useOverlaySettingsCatalog,OVERLAY_SETTINGS_HANDLER,currentOverlayTarget,initialState,replay,useWorkspaceActivityCancellation});
 Object.assign(environment,{useWorkspaceEvidenceScaleSettings,EVIDENCE_SCALE_SETTINGS_HANDLER,currentEvidenceScaleTarget,trackData:{tracks:[]},viewerProject:false,referenceIntent:{token:{},isCurrent:()=>true}});
 environment.work={...environment.work,state:{genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',reference:'ACGT',sourceVersion:'SIMULATED-v1'},events:[],revision:0};environment.work.initial=environment.work.state;environment.workRef.current=environment.work;environment.state={...environment.work.state,view:{panel:savedPanel}};
 for(const [setter,key,label]of [['setModal','modal','modal']])environment[setter]=value=>{environment[key]=value;calls.push([label,value]);};
 for(const [name,body]of Object.entries(sceneCallbacks))environment.menuCallbacks[name]=Function('environment',`with(environment){return (${body});}`)(environment);
 const Component=Function('environment',`return function View(){with(environment){${body};useLayoutEffect(()=>capture({commands:workspaceCommands,request:scientificDestinationRequest,settingsRequest:settingsDestinationRequest,retire:retireScientificDestination,shownPanel,toolOpen,scientificVisible,close:${closeSource},closeSettings:${settingsCloseSource}}));return null;}};`)(environment);
 const canvas={width:20,height:20},root=createRoot(canvas),render=async()=>act(async()=>root.render(React.createElement(Component)));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render();await run({get current(){return current;},environment,calls,render,unmount:async()=>act(async()=>root.unmount())});}
 finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
}
for(const id of ids)test(`actual App ${id} handler opens only its historical task and owned focus request`,()=>mounted(async f=>{
 const before=structuredClone({work:f.environment.work,historyIndex:f.environment.historyIndex});let outcome;await act(async()=>{outcome=f.current.commands.invoke(id);});assert.equal(outcome.executed,true);
 assert.equal(f.current.request.id,id);assert.equal(typeof f.current.request.token,'object');assert.equal(f.current.request.isCurrent(),true);
 assert.equal(f.current.shownPanel,id.startsWith('models.')?'training':'alphafold');assert.equal(f.current.toolOpen,true,'actual historical shownPanel must open the real Drawer');
 assert.deepEqual(f.calls.filter(item=>item[0]==='panel'),[['panel',id.startsWith('models.')?'training':'alphafold']]);
 assert.ok(f.calls.some(item=>item[0]==='menu'&&item[1]===false));assert.ok(f.calls.some(item=>item[0]==='context'&&item[1]===null));
 assert.deepEqual({work:f.environment.work,historyIndex:f.environment.historyIndex},before,'task inspection does not exit replay or rewrite form/history');
},{historical:true}));
test('actual App command replacement, close, auth ABA and unmount retire original focus intent',()=>mounted(async f=>{
 await act(async()=>{f.current.commands.invoke(ids[0]);});const original=f.current.request;
 await act(async()=>{f.current.commands.invoke(ids[1]);});assert.equal(original.isCurrent(),false);assert.notEqual(f.current.request.token,original.token);
 const second=f.current.request;await act(async()=>{f.current.commands.invoke('view.dock');});assert.equal(second.isCurrent(),false);assert.equal(f.current.request,null);
 await act(async()=>{f.current.commands.invoke(ids[2]);});const closed=f.current.request;assert.equal(typeof f.current.retire,'function');await act(async()=>f.current.retire());assert.equal(closed.isCurrent(),false);
 await act(async()=>{f.current.commands.invoke(ids[3]);});const actorRequest=f.current.request,session=f.environment.authIdentity.current;f.environment.authIdentity.current={phase:'verified'};assert.equal(actorRequest.isCurrent(),false,'same-account new auth lifetime must retire synchronously');await f.render();f.environment.authIdentity.current=session;await f.render();assert.equal(actorRequest.isCurrent(),false,'ABA cannot revive request');
 await act(async()=>{f.current.commands.invoke(ids[4]);});const unmounted=f.current.request;await f.unmount();assert.equal(unmounted.isCurrent(),false);
}));
test('actual Drawer receives request and close retires it before old close semantics',()=>{
 const drawers=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name==='ScientificToolDrawer');assert.equal(drawers.length,1);
 const attribute=name=>drawers[0].attributes.find(item=>item.name?.name===name).value.expression;
 assert.equal(attribute('destinationRequest').name,'scientificDestinationRequest');
 assert.equal(attribute('open').name,'scientificVisible');assert.equal(attribute('shownPanel').name,'shownPanel');
 const projected=declaration('collectionVisible').declarations.find(item=>item.id.name==='scientificVisible').init;assert.equal(projected.callee.object.name,'ordinarySurfaces');assert.equal(projected.callee.property.name,'visible');assert.equal(projected.arguments[0].value,'tool');assert.equal(projected.arguments[1].name,'toolOpen','real tool eligibility still feeds owned presentation');
 const close=attribute('onClose').body.body;assert.equal(close.length,1);assert.equal(close[0].type,'IfStatement');assert.equal(close[0].test.callee.object.name,'ordinarySurfaces');assert.equal(close[0].test.callee.property.name,'dismiss');assert.equal(close[0].test.arguments[0].value,'tool');assert.equal(close[0].consequent.expression.callee.name,'retireScientificDestination','only successful current presentation dismissal retires task focus');assert.doesNotMatch(source.slice(closeNode.start,closeNode.end),/setPanel|showScientificTaskPanel|action\(/,'V5 IMM05 close is presentation, not navigation or scientific mutation');
 const activation=nodes.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='activatePanel');assert.equal(activation.body.body[0].type,'IfStatement');assert.equal(activation.body.body[0].test.argument.callee.object.name,'ordinarySurfaces');assert.equal(activation.body.body[0].test.argument.callee.property.name,'activate');assert.equal(activation.body.body[1].expression.callee.name,'retireScientificDestination');
});
test('actual close hides historical saved tool panel without changing replay or stored panel',()=>mounted(async f=>{
 assert.equal(f.current.shownPanel,'training');assert.equal(f.current.toolOpen,true);
 await act(async()=>{f.current.commands.invoke('protein.predict');});const request=f.current.request;assert.equal(f.current.shownPanel,'alphafold');
 await act(async()=>f.current.close());assert.equal(request.isCurrent(),false);assert.equal(f.current.request,null);assert.equal(f.current.shownPanel,'alphafold','V5 IMM05 preserves selected family while hiding');assert.equal(f.current.toolOpen,true,'underlying tool remains eligible; only presentation closes');assert.equal(f.current.scientificVisible,false);
 assert.equal(f.environment.historyIndex,3);assert.equal(f.environment.state.view.panel,'training');
 f.environment.authIdentity.current={phase:'verified'};await f.render();assert.equal(f.current.shownPanel,'training','retired local override must not affect the next owner');
},{historical:true,savedPanel:'training'}));

test('actual settings handlers open their existing surfaces without changing history or running science',()=>mounted(async f=>{
 let old;
 for(const {id,panel}of workspaceSettingsDestinations){
  f.calls.length=0;await act(async()=>{assert.equal(f.current.commands.invoke(id).executed,true,id);});
  const request=f.current.settingsRequest;assert.equal(request.id,id);assert.equal(request.isCurrent(),true);if(old)assert.equal(old.isCurrent(),false);old=request;
  if(panel==='history'){assert.equal(f.current.shownPanel,'history');assert.equal(f.calls.some(call=>['action','panel','automatic','menu'].includes(call[0])),false);assert.equal(f.environment.historyIndex,3);continue;}
  const destination=panel==='automatic'?['automatic',true]:panel==='collection'?['menu',true]:['modal',panel];
  assert.ok(f.calls.some(call=>JSON.stringify(call)===JSON.stringify(destination)));assert.equal(f.calls.some(call=>['action','panel'].includes(call[0])),false);assert.equal(f.environment.historyIndex,3);
 }
 await act(async()=>f.current.commands.invoke('view.dock'));assert.equal(old.isCurrent(),false);assert.equal(f.current.settingsRequest,null);
},{historical:true}));

test('settings providers wrap actual surfaces with their real visibility and shared owner',()=>{
 const providers=nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='SettingsDestinationProvider');const historical=providers.filter(node=>node.openingElement.attributes.some(item=>item.name?.name==='panel'&&item.value.value==='history'));assert.equal(historical.length,1);assert.equal(providers.filter(node=>!historical.includes(node)).length,6,'original six providers remain');const historyOpen=historical[0].openingElement.attributes.find(item=>item.name?.name==='open').value.expression;assert.equal(source.slice(historyOpen.start,historyOpen.end),"historyVisible&&shownPanel==='history'");assert.ok(historical[0].children.some(node=>node.type==='JSXElement'&&node.openingElement.name.name==='WorkspaceHistoryPanel'));
 for(const [panel,child,open]of [['automatic','section','automaticVisible'],['collection','WorkspaceCollectionSidebar','collectionVisible'],['layout-arrangement','LayoutArrangementDialog',true],['scene-controls','SceneControlsDialog',true],['workspace-status','WorkspaceStatusDialog',true],['workspace-menu','WorkspaceMenuDialog',true]]){
  const provider=providers.find(node=>node.openingElement.attributes.some(item=>item.name?.name==='panel'&&item.value.value===panel));assert.ok(provider,panel);
  const attr=name=>provider.openingElement.attributes.find(item=>item.name?.name===name).value.expression;
  assert.equal(attr('owner').name,'settingsSourceOwner');assert.equal(attr('request').name,'settingsDestinationRequest');assert.equal(open===true?attr('open').value:attr('open').name,open);
  assert.ok(provider.children.some(node=>node.type==='JSXElement'&&node.openingElement.name.name===child));
 }
});

test('settings close and visibility retirement prevent an old request reviving on a legacy reopen',()=>mounted(async f=>{
 await act(async()=>f.current.commands.invoke('settings.layout'));const request=f.current.settingsRequest;assert.equal(request.isCurrent(),true);
 await act(async()=>f.current.closeSettings());assert.equal(request.isCurrent(),false);assert.equal(f.current.settingsRequest,null);
 f.environment.modal='layout-arrangement';await f.render();assert.equal(f.current.settingsRequest,null);assert.equal(request.isCurrent(),false);
 await act(async()=>f.current.commands.invoke('settings.layout'));const escaped=f.current.settingsRequest;f.environment.modal=null;await f.render();assert.equal(escaped.isCurrent(),false);assert.equal(f.current.settingsRequest,null,'Escape/general modal close must also retire');
 await act(async()=>f.current.commands.invoke('settings.orfs'));const automatic=f.current.settingsRequest;f.environment.automationOpen=false;await f.render();assert.equal(automatic.isCurrent(),false);
 await act(async()=>f.current.commands.invoke('settings.layers'));const collection=f.current.settingsRequest;f.environment.menuOpen=false;await f.render();assert.equal(collection.isCurrent(),false);
}));
test('actual pending settings focus retires on remote source edit but not harmless view delivery',()=>mounted(async f=>{
 await act(async()=>f.current.commands.invoke('settings.motifs.threshold'));const request=f.current.settingsRequest;assert.equal(request.isCurrent(),true);
 const original=f.environment.work,viewReceipt={...original,revision:1,events:[{id:'view-1',type:'view'}]};f.environment.workRef.current=viewReceipt;assert.equal(request.isCurrent(),true,'harmless view ACK must not retire same-source settings focus');
 const changed={...viewReceipt,state:{...original.state,sequence:'AGGT'},revision:2,events:[...viewReceipt.events,{id:'edit-2',type:'edit'}]};f.environment.workRef.current=changed;assert.equal(request.isCurrent(),false,'remote DNA source changed before any render: late focus must already reject');
 f.environment.work=changed;f.environment.state={...changed.state,view:original.state.view};await f.render();f.environment.work=original;f.environment.workRef.current=original;f.environment.state={...original.state,view:{panel:'explore'}};await f.render();assert.equal(request.isCurrent(),false,'source ABA cannot revive pending intent');assert.equal(f.calls.some(call=>call[0]==='action'),false);
}));
test('actual scene/status menu callbacks open their shared modal routes without leaving replay or running science',()=>mounted(async f=>{
 for(const [id,modal]of [['view.scene-controls','scene-controls'],['workspace.status','workspace-status']]){f.calls.length=0;await act(async()=>{assert.equal(f.current.commands.invoke(id).executed,true,id);});assert.ok(f.calls.some(call=>call[0]==='modal'&&call[1]===modal));assert.equal(f.calls.some(call=>['action','panel'].includes(call[0])),false);assert.equal(f.environment.historyIndex,3);}
 for(const id of ['settings.navigation.scale.gene','settings.status.retry']){await act(async()=>f.current.commands.invoke(id));const request=f.current.settingsRequest;assert.equal(request.isCurrent(),true);f.environment.modal=null;await f.render();assert.equal(request.isCurrent(),false);assert.equal(f.current.settingsRequest,null);}
},{historical:true}));
test('actual App status dialog and original footer share the same live store/callback props, not a new save authority',()=>{
 const footer=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='WorkspaceStatusbar'),dialog=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='WorkspaceStatusDialog');assert.ok(footer);assert.ok(dialog);assert.equal(footer.attributes.find(item=>item.type==='JSXSpreadAttribute').argument.name,'workspaceStatusProps');assert.equal(dialog.attributes.find(item=>item.name?.name==='statusProps').value.expression.name,'workspaceStatusProps');
 const props=declaration('workspaceStatusProps').declarations[0].init;assert.equal(props.properties.find(item=>item.key?.name==='actionStatus').value.name,'actionStatus');assert.equal(props.properties.find(item=>item.key?.name==='draftPending').value.name,'draftPending');assert.equal(props.properties.find(item=>item.key?.name==='busy').value.name,'busy');
 for(const name of ['SceneControlsDialog','WorkspaceStatusDialog']){const element=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name===name),close=element.attributes.find(item=>item.name?.name==='onClose').value.expression;assert.equal(close.body.body[0].expression.callee.name,'retireSettingsDestination');assert.equal(close.body.body[1].expression.callee.name,'setModal');}
});
