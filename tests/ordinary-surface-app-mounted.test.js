import {workspaceLayoutKey,workspaceLayoutRecord} from '../shared/workspace-layout-preferences.js';
// Actual App command/declaration bindings + actual layout/field/modal stores.
// The source-selected real drawer wrapper has a field-store probe, not a claim
// that every scientific panel or browser scroll geometry is mounted here.
import test from 'node:test';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import assert from 'node:assert/strict';
import React,{act,useRef,useState,useMemo,useLayoutEffect,useImperativeHandle} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {useLayoutPreferences} from '../src/use-layout-preferences.js';
import {useModalSession} from '../src/use-modal-session.js';
import {useWorkspaceField} from '../src/use-workspace-field.js';
import {useWorkspaceCommands} from '../src/use-workspace-commands.js';
import {useWorkspaceActivityCancellation} from '../src/use-workspace-activity-cancellation.js';
import {useProfileSettingsCatalog} from '../src/use-profile-settings-catalog.js';
import {useOverlaySettingsCatalog} from '../src/use-overlay-settings-catalog.js';
import {OVERLAY_SETTINGS_HANDLER,currentOverlayTarget} from '../shared/overlay-settings.js';
import {useWorkspaceEvidenceScaleSettings} from '../src/use-workspace-evidence-scale-settings.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';
import {PROFILE_SETTINGS_HANDLER,verifiedProfileTarget} from '../shared/profile-settings.js';
import {useWorkspaceSurfaces} from '../src/use-workspace-surfaces.js';
import {useWorkspaceKeyboard} from '../src/use-workspace-keyboard.js';
import {workspacePanelSurface} from '../shared/workspace-command-surfaces.js';
import {keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands} from '../shared/workspace-menu-commands.js';
import {workspaceSettingsDestinations} from '../shared/workspace-settings-destinations.js';
import {createSettingsSourceGuard} from '../shared/settings-source-guard.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {dockVisibility} from '../shared/layout-preferences.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {initialState,applyAction,replay} from '../shared/model.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),app=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration;
const binding=(pattern,id)=>pattern?.type==='Identifier'?pattern.name===id:pattern?.type==='ArrayPattern'?pattern.elements.some(item=>binding(item,id)):pattern?.type==='ObjectPattern'?pattern.properties.some(item=>binding(item.value,id)):false;
function declarator(id){const found=app.body.body.filter(node=>node.type==='VariableDeclaration').flatMap(node=>node.declarations).filter(node=>binding(node.id,id));assert.equal(found.length,1,id);return found[0];}
const statement=id=>{const node=app.body.body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>binding(item.id,id)));assert.ok(node,id);return source.slice(node.start,node.end);},declaration=id=>'const '+source.slice(declarator(id).start,declarator(id).end)+';';
function all(node,out=[]){if(!node||typeof node!=='object')return out;if(node.type)out.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(item=>all(item,out)):all(value,out);return out;}
const appNodes=all(ast),element=name=>{const found=appNodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name===name);assert.equal(found.length,1,name);return found[0];},attribute=(node,key)=>node.attributes.find(item=>item.name?.name===key)?.value?.expression;
const layoutSwitchNode=app.body.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='requestLayout'),layoutSwitch=source.slice(layoutSwitchNode.start,layoutSwitchNode.end);
const dismissNode=app.body.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='dismissWorkspaceTransient'),dismissSource=source.slice(dismissNode.start,dismissNode.end);
const activateNode=app.body.body.find(node=>node.type==='FunctionDeclaration'&&node.id.name==='activatePanel'),activateSource=source.slice(activateNode.start,activateNode.end),keyboardNode=app.body.body.find(node=>node.type==='ExpressionStatement'&&node.expression?.callee?.name==='useWorkspaceKeyboard'),keyboardSource=source.slice(keyboardNode.start,keyboardNode.end),drawerCloseNode=attribute(element('ScientificToolDrawer'),'onClose'),drawerClose=source.slice(drawerCloseNode.start,drawerCloseNode.end);
const expressions={collection:attribute(element('WorkspaceCollectionSidebar'),'open'),inspector:attribute(element('WorkspaceInspector'),'open'),tool:attribute(element('ScientificToolDrawer'),'open'),toolPanel:attribute(element('ScientificToolDrawer'),'shownPanel')};
const automatic=appNodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name==='section'&&node.attributes.some(item=>item.name?.name==='className'&&item.value?.value==='automation-panel'));assert.equal(automatic.length,1);expressions.automatic=attribute(automatic[0],'hidden');
const menu=declarator('menuCallbacks').init,callbacks=['onRequestLayout','onOpenControls','onToggleAutomatic','onToggleCollection','onToggleProperties','onToggleDock','onConventional','onSceneControls','onWorkspaceStatus'].map(name=>{const property=menu.properties.find(item=>item.key?.name===name);assert.ok(property,name);return source.slice(property.start,property.end);}).join(',');
const commandBody=source.slice(declarator('commandGeneration').start-'const '.length,app.body.body.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>binding(item.id,'boundMenuCommands'))).end);
const drawer=await readFile(new URL('../src/ScientificToolDrawer.jsx',import.meta.url),'utf8'),drawerNode=all(parse(drawer,{sourceType:'module',plugins:['jsx']})).find(node=>node.type==='JSXElement'&&node.openingElement.name.name==='div'&&node.openingElement.attributes.some(item=>item.name?.name==='className'&&item.value?.value==='tool-drawer'));assert.ok(drawerNode);
async function mounted(run,{layout='immersive',keyboard=false}={}){
 const key='__ordinarySurface'+(++serial),previous=Object.fromEntries(['IS_REACT_ACT_ENVIRONMENT','localStorage','window','document','requestAnimationFrame','cancelAnimationFrame'].map(name=>[name,globalThis[name]])),storage=new Map(),listeners=new Map(),calls=[];let root,current,form,container;
 const user={id:'surface-actor-'+serial,name:'SIMULATED owner',guest:false},state=applyAction(initialState(),{type:'load',id:'fixture',payload:{genome:'custom',chrom:'SIMULATED-surface',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}),work={id:'surface-work-'+serial,owner:user.id,initial:state,state,revision:0,events:[]},pinned={id:'retained-card',source:'SIMULATED',start:2,end:3},draft={owner:work.id,sequence:'AGGT'+state.sequence.slice(4),operationId:'retained-operation'},before=structuredClone({work,draft});
 storage.set(workspaceLayoutKey(user.id,work.id),JSON.stringify(workspaceLayoutRecord(user.id,work.id,{layout,arrangements:{studio:{dockOpen:true,pinnedCards:[pinned]},immersive:{dockOpen:true,pinnedCards:[pinned]}}})));
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};globalThis.window={navigator:{userAgent:'SIMULATED mounted source fixture'},addEventListener:(name,fn)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener:(name,fn)=>listeners.get(name)?.delete(fn)};globalThis.document={activeElement:null,querySelectorAll:()=>[],getElementById:()=>null};let frame=0;globalThis.requestAnimationFrame=()=>++frame;globalThis.cancelAnimationFrame=()=>{};
 const actor=createVerifiedToolActor(user.id);
 function OwnedForm({workspaceId}){const [text,setText]=useWorkspaceField(workspaceId,'training','functionText','SIMULATED default'),instance=useRef({});useLayoutEffect(()=>{const value={text,setText,instance:instance.current};form=value;return()=>{if(form===value)form=null;};});return null;}
 const Native=React.forwardRef(function Native({tag,...props},ref){const node=useRef(null);if(!node.current)node.current={tag,scrollTop:0,addEventListener(){},removeEventListener(){}};node.current.props=props;node.current.hidden=props.hidden===true;useImperativeHandle(ref,()=>node.current,[]);useLayoutEffect(()=>{container=node.current;return()=>{if(container===node.current)container=null;};},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 globalThis[key]={OwnedForm,native:(type,props,...children)=>React.createElement(typeof type==='string'?Native:type,typeof type==='string'?{...props,tag:type}:props,...children)};
 try{
  const reactURL=pathToFileURL(require.resolve('react')).href,wrapper=`import React from ${JSON.stringify(reactURL)};const {OwnedForm,native}=globalThis[${JSON.stringify(key)}];export default function DrawerBoundary({open,shownPanel,workspaceId,scrollRef}){return ${drawer.slice(drawerNode.openingElement.start,drawerNode.openingElement.end)}{shownPanel==='training'&&<OwnedForm workspaceId={workspaceId}/>}</div>;}`,compiled=await transform(wrapper,{loader:'jsx',format:'esm',jsxFactory:'native'}),Boundary=(await import('data:text/javascript;base64,'+Buffer.from(compiled.code).toString('base64'))).default;
  const environment={React,useRef,useState,useMemo,useLayoutEffect,useLayoutPreferences,useModalSession,useWorkspaceCommands,useWorkspaceSurfaces,useWorkspaceKeyboard,workspacePanelSurface,keyboardTextOwnsEvent,lensOpen:false,advancedEditing:false,noteEditor:null,interactionMode:"orbit",draftPending:false,range:{start:0,end:0},runSnapshotInspection:null,setHistoryIndex:value=>calls.push(["history",value]),setPlaying:value=>calls.push(["playing",value]),setAdvancedEditing:value=>calls.push(["advanced",value]),setLensOpen:value=>calls.push(["lens",value]),setInteractionMode:value=>calls.push(["mode",value]),setNoteEditor:value=>calls.push(["note",value]),undo:()=>{},frameOpenedDNA:()=>{},frameSelection:()=>{},documentSubmissionRef:{current:null},createWorkspaceMenuCommandHandlers,bindWorkspaceMenuCommands,workspaceSettingsDestinations,createSettingsSourceGuard,declaredSourceVersion,dockVisibility,activeDockDraft:()=>false,user,work,state,localDraft:draft,graphicsLost:false,historyIndex:null,statusIdentity:{current:{userId:user.id}},authIdentity:{current:{phase:'verified',userId:user.id}},authPhase:'verified',loadGeneration:{current:1},workRef:{current:work},committedDraftAcceptance:{current:{historyIndex:null}},readOnlyProject:false,navigationPreview:null,busy:false,activeStrand:'+',shownView:state.view,tools:[],researchProjects:[],setNotice:()=>{},setAuthMode:()=>{},setCommandDesignKind:()=>{throw Error('Unexpected tool-kind mutation');},setCommandResearchKind:()=>{throw Error('Unexpected project mutation');},activatePanel:()=>{throw Error('Wrong generic activation path');},share:()=>{throw Error('Unexpected share');},action:async(...args)=>calls.push(args),capture:value=>{current=value;},Boundary};
  Object.assign(environment,{useProfileSettingsCatalog,PROFILE_SETTINGS_HANDLER,verifiedProfileTarget,useOverlaySettingsCatalog,OVERLAY_SETTINGS_HANDLER,currentOverlayTarget,initialState,replay,useWorkspaceActivityCancellation});
  Object.assign(environment,{useWorkspaceEvidenceScaleSettings,EVIDENCE_SCALE_SETTINGS_HANDLER,currentEvidenceScaleTarget,trackData:{tracks:[]},viewerProject:false,referenceIntent:{token:{},isCurrent:()=>true}});
  const selected=statement('inspectionDocument')+'\n'+['panel','automationOpen','keepDraftDock','modal','contextMenu','shellMenuQuery','evidenceControlsOpen'].map(declaration).join('\n')+'\n'+['contextMenuController','setContextMenu','advancedScopeControls','setPanel'].map(declaration).join('\n')+'\n'+statement('layout')+'\n'+['editorDockOpen','propertiesOpen','menuOpen','setMenuOpen','setDockOpen','setPropertiesOpen','setAutomationOpen','setEvidenceControlsOpen'].map(declaration).join('\n')+'\n'+['scientificDestinationEpoch','scientificTaskOwner','historyPresentationOwner','historyPresentation','shownPanel','toolOpen','surfaceSession','historyFilterOwner','historyFilterModal','historyFilterOpening','surfaceFocusOwner','surfaceFocusGuard','ordinarySurfaces','collectionVisible'].map(statement).join('\n');
  const body=`return function View(){with(environment){${selected}${layoutSwitch}${activateSource}const menuCallbacks={${callbacks}};${commandBody}${keyboard?dismissSource+keyboardSource:""}useLayoutEffect(()=>capture({commands:workspaceCommands,presentation,layout,shownPanel,toolOpen,modal,contextMenu,setContextMenu,workspaceRoot,closeDrawer:${drawerClose},settingsRequest:settingsDestinationRequest,collectionVisible:${source.slice(expressions.collection.start,expressions.collection.end)},inspectorVisible:${source.slice(expressions.inspector.start,expressions.inspector.end)},automaticVisible:!(${source.slice(expressions.automatic.start,expressions.automatic.end)}),toolVisible:${source.slice(expressions.tool.start,expressions.tool.end)},setModal}));return React.createElement(Boundary,{open:${source.slice(expressions.tool.start,expressions.tool.end)},shownPanel:${source.slice(expressions.toolPanel.start,expressions.toolPanel.end)},workspaceId:work.id,scrollRef:ordinarySurfaces.refs.tool});}};`;
  const View=Function('environment',body)(environment),canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async()=>act(async()=>root.render(React.createElement(View)));await render();
  await run({get current(){return current;},get form(){return form;},get container(){return container;},calls,work,draft,pinned,before,environment,render,press:async(key,patch={})=>act(async()=>{const event={key,target:{tagName:"DIV",closest:()=>null},preventDefault(){this.defaultPrevented=true;},...patch};for(const listener of [...(listeners.get("keydown")||[])])listener(event);}),invoke:async id=>act(async()=>{assert.equal(current.commands.invoke(id).executed,true,id);})});
 }finally{if(root)await act(async()=>root.unmount());actor.retire();delete globalThis[key];for(const [name,value]of Object.entries(previous))if(value===undefined)delete globalThis[name];else globalThis[name]=value;}
}
test('actual Immersive collection then automatic task replaces the ordinary surface, preserving deliberate dock and pinned card',()=>mounted(async f=>{
 assert.equal(f.current.layout,'immersive');assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);await f.invoke('workspace.open');assert.equal(f.current.collectionVisible,true);await f.invoke('automatic.open');assert.equal(f.current.automaticVisible,true);assert.equal(f.current.collectionVisible,false,'a different ordinary task must replace collection in Immersive');assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
}));
test('actual Immersive tool hide does not reset selected family, owned form or retained real-wrapper host scroll',()=>mounted(async f=>{
 await f.invoke('models.pretrained');assert.equal(f.current.shownPanel,'training');assert.equal(f.current.toolVisible,true);assert.ok(f.form);await act(async()=>f.form.setText('Manual retained function'));const instance=f.form.instance,container=f.container;container.scrollTop=173;await f.invoke('workspace.open');assert.equal(f.current.collectionVisible,true);assert.equal(f.current.toolVisible,false,'opening collection must hide ordinary scientific presentation');assert.equal(f.current.shownPanel,'training','do not hide by replacing the actual conditional tool family');assert.equal(f.form.text,'Manual retained function');assert.equal(f.form.instance,instance);assert.equal(f.container,container);assert.equal(f.container.scrollTop,173);await f.invoke('models.pretrained');assert.equal(f.current.toolVisible,true);assert.equal(f.form.text,'Manual retained function');assert.equal(f.form.instance,instance);assert.equal(f.container.scrollTop,173);assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
}));
test('actual Immersive inspector does not remain an extra ordinary surface behind a newly opened Scene dialog',()=>mounted(async f=>{
 await f.invoke('view.properties');assert.equal(f.current.inspectorVisible,true);await f.invoke('view.scene-controls');assert.equal(f.current.modal,'scene-controls');assert.equal(f.current.inspectorVisible,false,'new ordinary modal owns presentation instead of stacking inspector');assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
}));
test('Studio retains deliberately independent ordinary panels and current source/form/dock/pin behavior',()=>mounted(async f=>{
 await f.invoke('workspace.open');await f.invoke('automatic.open');await f.invoke('view.properties');assert.equal(f.current.automaticVisible,false,'an accepted Inspector handoff exposes it before a later explicit Automatic request');await f.invoke('automatic.open');await f.invoke('models.pretrained');assert.equal(f.current.automaticVisible,true);assert.equal(f.current.inspectorVisible,true);assert.equal(f.current.toolVisible,true);assert.equal(f.current.shownPanel,'training');assert.ok(f.form);await act(async()=>f.form.setText('Studio retained text'));await f.invoke('workspace.open');assert.equal(f.current.collectionVisible,true);assert.equal(f.form.text,'Studio retained text');assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
},{layout:'studio'}));

test('actual Escape dismisses current collection without replacing hidden retained scientific family or draft',()=>mounted(async f=>{
 await f.invoke('models.pretrained');await act(async()=>f.form.setText('Escape retained input'));const instance=f.form.instance;await f.invoke('workspace.open');assert.equal(f.current.collectionVisible,true);assert.equal(f.current.toolVisible,false);f.calls.length=0;
 await f.press('Escape');assert.equal(f.current.collectionVisible,false);assert.equal(f.current.shownPanel,'training','Escape hides presentation, not the retained scientific family');assert.equal(f.form.instance,instance);assert.equal(f.form.text,'Escape retained input');assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[],'ordinary dismissal does not reset unrelated editors or write view actions');
},{keyboard:true}));

test('actual Drawer close callback hides only owned scientific presentation without replacing family or emitting view',()=>mounted(async f=>{
 await f.invoke('models.pretrained');await act(async()=>f.form.setText('Close retained input'));const instance=f.form.instance;f.calls.length=0;await act(async()=>f.current.closeDrawer());assert.equal(f.current.toolVisible,false);assert.equal(f.current.shownPanel,'training');assert.equal(f.form.instance,instance);assert.equal(f.form.text,'Close retained input');assert.deepEqual(f.calls,[]);assert.deepEqual({work:f.work,draft:f.draft},f.before);
}));

test('actual context menu consumes the first Escape, leaving its ordinary owner mounted and visible',()=>mounted(async f=>{
 await f.invoke('models.pretrained');await act(async()=>f.current.setContextMenu({x:10,y:20}));assert.ok(f.current.contextMenu);f.calls.length=0;await f.press('Escape');assert.equal(f.current.contextMenu,null);assert.equal(f.current.toolVisible,true,'first Escape belongs to the context menu');assert.equal(f.current.shownPanel,'training');assert.deepEqual(f.calls,[]);
},{keyboard:true}));

for(const layout of ['studio','immersive'])test('actual '+layout+' explicit close/reopen retains tool family, field instance, scroll and draft',()=>mounted(async f=>{
 await f.invoke('models.pretrained');await act(async()=>f.form.setText('Both layouts retained'));const instance=f.form.instance,node=f.container;node.scrollTop=143;await act(async()=>f.current.closeDrawer());assert.equal(f.current.toolVisible,false);assert.equal(f.current.shownPanel,'training');assert.equal(f.form.instance,instance);assert.equal(f.form.text,'Both layouts retained');assert.equal(node.scrollTop,143);await f.invoke('models.pretrained');assert.equal(f.current.toolVisible,true);assert.equal(f.form.instance,instance);assert.equal(node.scrollTop,143);assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual(f.calls,[]);assert.deepEqual({work:f.work,draft:f.draft},f.before);
},{layout,keyboard:true}));

for(const layout of ['studio','immersive'])test(`actual ${layout} closed tool stays closed across a navigation generation and explicitly reopens with its retained form`,()=>mounted(async f=>{
 await f.invoke('models.pretrained');await act(async()=>f.form.setText('Retained across chromosome navigation'));
 const instance=f.form.instance;await act(async()=>f.current.closeDrawer());assert.equal(f.current.toolVisible,false);
 f.environment.loadGeneration.current++;await f.render();
 assert.equal(f.current.toolVisible,false,'new navigation authority does not undo an explicit presentation close');
 assert.equal(f.current.shownPanel,'training');assert.equal(f.form.instance,instance);assert.equal(f.form.text,'Retained across chromosome navigation');
 await f.invoke('models.pretrained');assert.equal(f.current.toolVisible,true);assert.equal(f.form.instance,instance);assert.equal(f.form.text,'Retained across chromosome navigation');
 assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
},{layout}));

test('actual Studio owned Escape hides only latest ordinary surface and leaves independent panels and arrangements intact',()=>mounted(async f=>{
 await f.invoke('automatic.open');await f.invoke('view.properties');assert.equal(f.current.automaticVisible,false,'an accepted Inspector handoff exposes it before a later explicit Automatic request');await f.invoke('automatic.open');await f.invoke('models.pretrained');await f.invoke('workspace.open');const before=structuredClone(f.current.presentation);f.calls.length=0;await f.press('Escape');assert.equal(f.current.collectionVisible,false);assert.equal(f.current.automaticVisible,true);assert.equal(f.current.inspectorVisible,true);assert.equal(f.current.toolVisible,true);assert.equal(f.current.shownPanel,'training');assert.deepEqual(f.current.presentation,before);assert.deepEqual(f.calls,[]);
},{layout:'studio',keyboard:true}));

test('actual modal Escape restores underlying ordinary owner without a second close or family reset',()=>mounted(async f=>{
 await f.invoke('models.pretrained');const instance=f.form.instance;await f.invoke('view.scene-controls');assert.equal(f.current.toolVisible,false);await f.press('Escape');assert.equal(f.current.modal,null);assert.equal(f.current.toolVisible,true);assert.equal(f.current.shownPanel,'training');assert.equal(f.form.instance,instance);assert.deepEqual(f.calls,[]);
},{keyboard:true}));

test('actual owned Escape preserves composition, prevented events, modifiers and native editable/select ownership',()=>mounted(async f=>{
 await f.invoke('models.pretrained');const instance=f.form.instance;
 for(const patch of [{isComposing:true},{keyCode:229},{defaultPrevented:true},{ctrlKey:true},{metaKey:true},{altKey:true},{target:{tagName:'SELECT',closest:selector=>selector.includes('input,textarea,select')?{}:null}},{target:{isContentEditable:true,closest:()=>null}}]){f.calls.length=0;await f.press('Escape',patch);assert.equal(f.current.toolVisible,true);assert.equal(f.form.instance,instance);assert.deepEqual(f.calls,[]);}
 f.environment.interactionMode='draw';await f.render();await f.press('Escape');assert.deepEqual(f.calls,[['mode','orbit']],'scene cancellation still cancels only active placement, not underlying panels');assert.equal(f.current.toolVisible,true);
},{keyboard:true}));

test('actual App Escape closes only a current-root visible menu, never another root or inert retained menu',()=>mounted(async f=>{
 await f.invoke('models.pretrained');let focus=0;const menu=patch=>({open:true,isConnected:true,contains:()=>false,closest:()=>null,getClientRects:()=>[{}],querySelector:()=>({focus:()=>focus++}),...patch}),foreign=menu({}),inert=menu({closest:()=>({})}),stale=menu({isConnected:false}),hidden=menu({getClientRects:()=>[]}),live=menu({});
 f.current.workspaceRoot.current={querySelectorAll:()=>[stale,inert,hidden,live]};globalThis.document.querySelectorAll=()=>[foreign];await f.press('Escape');assert.equal(live.open,false);for(const retained of [foreign,inert,stale,hidden])assert.equal(retained.open,true);assert.equal(focus,1);assert.equal(f.current.toolVisible,true);assert.deepEqual(f.calls,[]);
},{keyboard:true}));

test('actual Studio Escape with no ordinary intent does not navigate, rewrite view or close deliberate dock/pins',()=>mounted(async f=>{
 await f.press('Escape');assert.equal(f.current.shownPanel,'explore');assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual(f.calls,[]);
},{layout:'studio',keyboard:true}));

test('palette suspension preserves the previous checked ordinary owner and toggles it closed',()=>mounted(async f=>{
 await f.invoke('automatic.open');assert.equal(f.current.automaticVisible,true);
 await act(async()=>f.current.setModal('commands'));assert.equal(f.current.automaticVisible,false,'palette suspends actual presentation');
 assert.equal(f.current.commands.resolve('automatic.open').checked,true,'checked state describes the pre-modal ordinary owner');
 await f.invoke('automatic.open');assert.equal(f.current.modal,null);assert.equal(f.current.automaticVisible,false,'toggling the prior owner closes it rather than treating modal suspension as closed');
 assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
}));

test('palette selects a retained but non-owning panel as a reopen, and ordinary modal close restores the current owner',()=>mounted(async f=>{
 await f.invoke('workspace.open');await f.invoke('automatic.open');assert.equal(f.current.collectionVisible,false);
 await act(async()=>f.current.setModal('commands'));assert.equal(f.current.commands.resolve('view.collection').checked,false);
 await f.invoke('view.collection');assert.equal(f.current.modal,null);assert.equal(f.current.collectionVisible,true);assert.equal(f.current.automaticVisible,false);
 await f.invoke('view.scene-controls');assert.equal(f.current.collectionVisible,false);await act(async()=>f.current.setModal(null));assert.equal(f.current.collectionVisible,true);
 assert.equal(f.current.presentation.dockOpen,true);assert.deepEqual(f.current.presentation.pinnedCards,[f.pinned]);assert.deepEqual({work:f.work,draft:f.draft},f.before);assert.deepEqual(f.calls,[]);
}));

test('actual Studio to Immersive entry admits at most one ordinary owner without overwriting Studio arrangement or form',()=>mounted(async f=>{
 await f.invoke('workspace.open');await f.invoke('automatic.open');await f.invoke('view.properties');assert.equal(f.current.automaticVisible,false,'an accepted Inspector handoff exposes it before a later explicit Automatic request');await f.invoke('automatic.open');await f.invoke('models.pretrained');await f.invoke('workspace.open');
 assert.equal(f.current.collectionVisible,true);assert.equal(f.current.automaticVisible,true);assert.equal(f.current.inspectorVisible,true);assert.equal(f.current.toolVisible,true);await act(async()=>f.form.setText('Across layout entry'));const instance=f.form.instance,studio=structuredClone(f.current.presentation);
 await f.invoke('layout.immersive');assert.equal(f.current.layout,'immersive');assert.ok(['collectionVisible','automaticVisible','inspectorVisible','toolVisible'].filter(id=>f.current[id]).length<=1,'layout entry must not expose all retained raw flags');
 await f.invoke('layout.studio');assert.deepEqual(f.current.presentation,studio);assert.equal(f.current.collectionVisible,true);assert.equal(f.current.automaticVisible,true);assert.equal(f.current.inspectorVisible,true);assert.equal(f.current.toolVisible,true);assert.equal(f.form.text,'Across layout entry');assert.equal(f.form.instance,instance);assert.deepEqual({work:f.work,draft:f.draft},f.before);
},{layout:'studio'}));
for(const layout of ['studio','immersive'])test(`${layout}: actual App cold dynamic scale command admits collection without a registered collection node`,()=>mounted(async f=>{
 assert.equal(f.current.collectionVisible,false);f.environment.trackData={tracks:[{id:'SIMULATED-cold',label:'SIMULATED cold signal',type:'bigWig',kind:'signal',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED',sourceVersion:'A',units:'fixture units',features:[]}]};await f.render();await act(async()=>f.current.setModal('commands'));
 const rows=searchWorkspaceCommands('SIMULATED-cold scale minimum',f.current.commands.context,f.current.commands.handlers),row=rows.find(row=>row.label.startsWith('Signal scale minimum'));
 assert.ok(row);assert.equal(row.enabled,true);assert.deepEqual(row.surface,{kind:'ordinary',id:'collection',intent:'open'});let result;await act(async()=>{result=f.current.commands.invoke(row.id);});assert.equal(result.executed,true);assert.equal(result.value,undefined);assert.equal(f.current.modal,null);assert.equal(f.current.collectionVisible,true);assert.equal(f.current.settingsRequest.id,row.id);assert.equal(f.current.settingsRequest.isCurrent(),true);assert.deepEqual(f.calls,[]);
},{layout}));
