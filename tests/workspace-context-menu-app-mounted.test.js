import {secondaryPointerActivation,isAppleKeyboardPlatform} from '../shared/platform-shortcuts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useRef,useMemo,useLayoutEffect,useInsertionEffect} from 'react';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {transform} from 'esbuild';
import {useWorkspaceContextMenu} from '../src/use-workspace-context-menu.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createModalSession} from '../shared/modal-session.js';
import {resolveWorkspaceCommand,resolveWorkspaceContextAction} from '../shared/workspace-command-registry.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {genomeControlOwnsInput} from '../shared/genome-input-ownership.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),tree=parse(source,{sourceType:'module',plugins:['jsx']}),nodes=[],menus=[],openerNodes=[],keys=new Set(['sceneCardLifetime','committedSceneCardLifetime','sceneCardContext','committedSceneCardContext','contextMenuOwner','contextMenuActions','contextMenuController']);
function walk(node){if(!node||typeof node!=='object')return;const text=Number.isInteger(node.start)?source.slice(node.start,node.end):'';
 if(node.type==='VariableDeclaration'&&node.declarations.some(item=>keys.has(item.id?.name)||item.id?.type==='ArrayPattern'&&item.id.elements.some(item=>item?.name==='setContextMenu')))nodes.push(node);
 if(node.type==='FunctionDeclaration'&&node.id.name==='readSceneCardContext')nodes.push(node);
 if(node.type==='ExpressionStatement'&&node.expression?.callee?.name==='useLayoutEffect'&&/committedSceneCard(?:Lifetime|Context)\.current=/.test(text))nodes.push(node);
 if(node.type==='ExpressionStatement'&&node.expression?.callee?.name==='useInsertionEffect'&&text.includes('contextMenuController.current=controller'))nodes.push(node);
 if(node.type==='JSXElement'&&node.openingElement.name?.name==='StudioContextMenu')menus.push(node);
 if(node.type==='JSXAttribute'&&['onPointerDown','onPointerUp','onKeyDown','onContextMenu'].includes(node.name?.name)&&text.includes('contextMenuActions.'))openerNodes.push(node);
 for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);
}walk(tree);assert.equal(menus.length,1);assert.equal(nodes.length,12,'actual App context/controller declarations and commit effects');
const menuCode=(await transform('function actualMenu(){return '+source.slice(menus[0].start,menus[0].end)+';}',{loader:'jsx',format:'esm'})).code;
const renderMenu=new Function('env','with(env){'+menuCode+';return actualMenu();}');
const bridge=new Function('env','with(env){'+nodes.sort((a,b)=>a.start-b.start).map(node=>source.slice(node.start,node.end)).join('\n')+';return {actions:contextMenuActions,externalClose:setContextMenu,element:renderMenu({...env,contextMenuActions})};}');
const app=tree.program.body.find(node=>node.type==='ExportDefaultDeclaration').declaration,bootGate=app.body.body.find(node=>node.type==='IfStatement'&&source.slice(node.test.start,node.test.end)==='!work');assert.ok(bootGate,'literal actual App missing-work return');
// Preserve the real gate position/test and every selected ownership hook. Only
// the boot branch's DOM children are omitted; this is not a whole-App mount.
const gatedBridge=new Function('env','with(env){'+[...nodes.map(node=>({start:node.start,code:source.slice(node.start,node.end)})),{start:bootGate.start,code:'if('+source.slice(bootGate.test.start,bootGate.test.end)+')return null;'}].sort((a,b)=>a.start-b.start).map(node=>node.code).join('\n')+';return {actions:contextMenuActions,externalClose:setContextMenu,element:renderMenu({...env,contextMenuActions})};}');
assert.equal(openerNodes.length,4);const openers=Object.fromEntries(openerNodes.map(node=>[node.name.name,new Function('env','with(env){return ('+source.slice(node.value.expression.start,node.value.expression.end)+');}') ]));
const text=value=>typeof value==='string'||typeof value==='number'?String(value):Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text(value.props.children):'';
async function fixture(run,{boot=false,deferredFocus=false}={}){
 const hosts=new Set(),events=new Map(),calls=[],focus=[],doc={activeElement:null,addEventListener(type,fn){const set=events.get(type)||new Set();set.add(fn);events.set(type,set);},removeEventListener:(type,fn)=>events.get(type)?.delete(fn)},emit=(type,target,isTrusted=true)=>{for(const fn of [...events.get(type)||[]])fn({type,target,isTrusted});};
 const rootNode={isConnected:true,ownerDocument:doc,contains:node=>hosts.has(node)||node===invoker||node===search||node===annotation},invoker={isConnected:true,ownerDocument:doc,getClientRects:()=>[{}],getBoundingClientRect:()=>({left:0,top:0,width:300,height:300}),closest:()=>null,focus(){doc.activeElement=this;focus.push('invoker');emit('focusin',this);}},search={...invoker,focus(){doc.activeElement=this;focus.push('search');emit('focusin',this);}},annotation={...invoker};doc.activeElement=invoker;
 const win={innerWidth:500,innerHeight:500,addEventListener:doc.addEventListener,removeEventListener:doc.removeEventListener,getComputedStyle:()=>({visibility:'visible'})};doc.defaultView=win;
 const frames=new Map();let frameId=0;const previous={window:globalThis.window,document:globalThis.document,raf:globalThis.requestAnimationFrame,cancel:globalThis.cancelAnimationFrame,resize:globalThis.ResizeObserver};globalThis.window=win;globalThis.document=doc;globalThis.requestAnimationFrame=fn=>{if(deferredFocus){const id=++frameId;frames.set(id,fn);return id;}fn();return 1;};globalThis.cancelAnimationFrame=id=>frames.delete(id);globalThis.ResizeObserver=class{observe(){}disconnect(){}};
 function hostFactory(){function Host({tag,...props}){const ref=useRef(null);if(!ref.current)ref.current={tag,isConnected:true,ownerDocument:doc,closest:selector=>selector==='.studio-app'?rootNode:null,getClientRects:()=>[{}],contains:node=>hosts.has(node),scrollIntoView(){},getBoundingClientRect:()=>({width:220,height:300}),focus(){doc.activeElement=this;focus.push(text(this.props.children));emit('focusin',this);}};const node=ref.current;node.props=props;node.disabled=!!props.disabled;useLayoutEffect(()=>{hosts.add(node);node.isConnected=true;let cleanup;if(typeof props.ref==='function')cleanup=props.ref(node);else if(props.ref)props.ref.current=node;return()=>{hosts.delete(node);node.isConnected=false;if(cleanup)cleanup();else if(typeof props.ref==='function')props.ref(null);else if(props.ref?.current===node)props.ref.current=null;};},[props.ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));}return {create:(type,props,...children)=>React.createElement(typeof type==='string'?Host:type,typeof type==='string'?{...props,tag:type}:props,...children),snapshot:()=>({children:[...hosts].map(node=>({type:node.tag,props:node.props}))})};}
 const state={genome:'custom',chrom:'SIMULATED',start:0,sequence:'ACGT',source:'SIMULATED'},work={id:'work',owner:'actor',state,initial:state,revision:0,events:[]},session={phase:'verified',userId:'actor'},modal=createModalSession('actor/work');let current,canEdit=true,render;
 const env={React,useState,useMemo,useRef,useLayoutEffect,useInsertionEffect,useWorkspaceContextMenu,resolveWorkspaceContextAction,renderMenu,work,state,inspectionDocument:state,user:{id:'actor'},historyIndex:null,layout:'immersive',authIdentity:{current:session},statusIdentity:{current:{userId:'actor'}},workRef:{current:work},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},workspaceRoot:{current:rootNode},selectionIntent:createSelectionIntent(),modal:null,tutorialOpen:false,noteEditor:null,captureModalSession:()=>modal.capture(),isCurrentModalSession:token=>modal.isCurrent(token),frameOpenedDNA:()=>calls.push('frame'),setInteractionMode:value=>calls.push(['select',value]),activatePanel:value=>calls.push(['edit',value]),setDockOpen:value=>calls.push(['dock',value]),setPropertiesOpen:value=>calls.push(['properties',value])};
 const handlers=Object.fromEntries(['view.frame','annotate.select','edit.advanced','view.properties','view.search'].map(id=>[id,()=>{}]));env.workspaceCommands={readContext:()=>({canEdit,readOnly:!canEdit}),readHandlers:()=>handlers};
 if(boot){env.work=null;env.workRef.current=null;env.workspaceRoot.current=null;}
 function Probe({Component}){const [position,setPosition]=useState(null);Object.assign(env,{surfaceSession:env.authIdentity.current,surfaceActor:env.user?.id,surfaceWorkspace:env.work?.id,surfaceGeneration:env.loadGeneration.current,contextMenu:position,rawSetContextMenu:setPosition,StudioContextMenu:Component});useLayoutEffect(()=>{if(current){current.actions.searchRef.current=search;current.actions.annotationRef.current=annotation;}});current=(boot?gatedBridge:bridge)(env);if(current)env.setContextMenu=current.externalClose;return current?.element??null;}
 try{return await mountedChrome('StudioChrome',{},async f=>{render=async patch=>{Object.assign(env,patch);await f.render({});};await run({env,work,state,session,modal,rootNode,invoker,search,annotation,calls,focus,events,emit,render,doc,flush:async()=>act(async()=>{const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();}),get menu(){return [...hosts].find(node=>node.props.role==='menu');},get current(){return current;},get position(){return env.contextMenu;},opener:name=>openers[name]({...env,contextMenuActions:current.actions,secondaryPointerActivation,isAppleKeyboardPlatform,genomeControlOwnsInput,typeFromScene:()=>{},contextGesture:env.contextGesture??(env.contextGesture={current:null})}),find:label=>[...hosts].find(node=>node.props.role==='menuitem'&&(node.props['aria-label']||text(node.props.children)).startsWith(label)),open:async()=>act(async()=>current.actions.open({x:40,y:40,invoker})),deny:()=>{canEdit=false;}});},{componentExport:'StudioContextMenu',hostFactory,wrap:Component=>React.createElement(Probe,{Component})});}finally{for(const [name,value]of [['window',previous.window],['document',previous.document],['requestAnimationFrame',previous.raf],['cancelAnimationFrame',previous.cancel],['ResizeObserver',previous.resize]])if(value===undefined)delete globalThis[name];else globalThis[name]=value;assert.equal([...events.values()].reduce((sum,set)=>sum+set.size,0),0,'actual owned listeners removed on unmount');}
}
test('actual App plus actual presentation hook preserves Search and preparation without global focus or mutation',()=>fixture(async f=>{
 await f.open();assert.ok(f.position);await act(async()=>f.find('Find gene').props.onClick());assert.ok(f.focus.includes('search'));assert.equal(f.position,null);
 await f.open();await act(async()=>f.find('Annotate selection').props.onClick());assert.deepEqual(f.calls,[['dock',true]]);assert.equal(f.position,null);assert.equal(f.current.actions.annotationFocusRequest.isCurrent(),true);assert.equal(f.current.actions.readAction('annotate').id,'context.annotate.prepare');
}));
test('actual App held preparation remains inert after precommit source selection session generation and history retirement',()=>fixture(async f=>{
 for(const kind of ['source','selection','session','generation','history']){await f.open();const held=f.current.element.props.onAnnotate,before=f.calls.length;if(kind==='source')f.env.workRef.current={...f.work,state:{...f.state,chrom:'other'}};if(kind==='selection')f.env.selectionIntent.invalidate();if(kind==='session')f.env.authIdentity.current={phase:'pending',userId:null};if(kind==='generation')f.env.loadGeneration.current++;if(kind==='history')f.env.committedDraftAcceptance.current={historyIndex:1};await act(async()=>held());assert.equal(f.calls.length,before,kind);f.env.workRef.current=f.work;f.env.authIdentity.current=f.session;f.env.committedDraftAcceptance.current={historyIndex:null};await f.render({});}
}));
test('actual App shared reason and compare-close protect replacement popup and deny retired annotation authority',()=>fixture(async f=>{
 await f.open();const old=f.position,held=f.current.element.props.onAnnotate,oldClose=f.current.element.props.onClose;await f.open();const replacement=f.position;await act(async()=>{oldClose({expectedPosition:old});held();});assert.ok(f.position===replacement);assert.deepEqual(f.calls,[]);f.deny();await act(async()=>f.current.element.props.onAnnotate());assert.deepEqual(f.calls,[]);await f.render({});assert.equal(f.find('Annotate selection').props['aria-disabled'],true);
}));
test('actual App pending field arrival retires on newer current or foreign focus modal and popup intent',()=>fixture(async f=>{
 for(const kind of ['focus','foreign-focus','modal','popup']){await f.open();await act(async()=>f.find('Annotate selection').props.onClick());const request=f.current.actions.annotationFocusRequest;assert.equal(request.isCurrent(),true);if(kind==='focus')await act(async()=>f.emit('focusin',f.search));if(kind==='foreign-focus')await act(async()=>f.emit('focusin',{}));if(kind==='modal')f.modal.intent();if(kind==='popup')await f.open();assert.equal(request.isCurrent(),false,kind);await f.render({});}
}));
test('actual App retained callbacks cannot borrow account ABA or a retired literal root',()=>fixture(async f=>{
 await f.open();const old=f.current.element.props.onAnnotate;f.env.authIdentity.current={phase:'verified',userId:'other'};f.env.statusIdentity.current={userId:'other'};await f.render({user:{id:'other'}});f.env.authIdentity.current={phase:'verified',userId:'actor'};f.env.statusIdentity.current={userId:'actor'};await f.render({user:{id:'actor'}});await act(async()=>old());assert.deepEqual(f.calls,[]);await f.open();const held=f.current.element.props.onAnnotate;f.env.workspaceRoot.current=null;await act(async()=>held());assert.deepEqual(f.calls,[]);
}));
test('actual App synchronous external dismissal retires callback before React commits',()=>fixture(async f=>{
 await f.open();const held=f.current.element.props.onAnnotate;await act(async()=>{f.env.setContextMenu(null);held();});assert.deepEqual(f.calls,[]);
}));
test('actual App current permission replacement blocks stale preparation before React commits',()=>fixture(async f=>{
 await f.open();const held=f.current.element.props.onAnnotate;f.env.workRef.current={...f.work,owner:'other',roles:{actor:'viewer'}};await act(async()=>held());assert.deepEqual(f.calls,[]);
}));
test('all six actual App context callbacks preserve original intent and once-only presentation dispatch',()=>fixture(async f=>{
 for(const label of ['Frame opened DNA','Select bases','Edit sequence','Properties','Annotate selection']){await f.open();const click=f.find(label).props.onClick;await act(async()=>{click();click();});}
 assert.deepEqual(f.calls,['frame',['select','select'],['edit','edit'],['properties',true],['dock',true]]);
}));
test('admitted Frame may open a new popup without old close clearing that replacement',()=>fixture(async f=>{
 await f.render({frameOpenedDNA:()=>{f.calls.push('frame');f.current.actions.open({x:80,y:80,invoker:f.invoker});}});await f.open();const old=f.position;await act(async()=>f.find('Frame opened DNA').props.onClick());assert.ok(f.position&&f.position!==old);assert.deepEqual(f.calls,['frame']);
}));
test('literal App keyboard and right-gesture callbacks preserve modifier IME and old-gesture ownership',()=>fixture(async f=>{
 const key=f.opener('onKeyDown'),event={key:'F10',shiftKey:true,target:f.invoker,currentTarget:f.invoker,preventDefault(){this.defaultPrevented=true;}};
 for(const extra of [{isComposing:true},{ctrlKey:true},{metaKey:true},{altKey:true}])await act(async()=>key({...event,...extra}));assert.equal(f.position,null);
 await act(async()=>key({...event}));assert.ok(f.position);await act(async()=>f.env.setContextMenu(null));
 const down=f.opener('onPointerDown'),up=f.opener('onPointerUp'),pointer={button:2,clientX:10,clientY:10,target:f.invoker,currentTarget:f.invoker};await act(async()=>down(pointer));f.env.selectionIntent.invalidate();await act(async()=>up(pointer));assert.equal(f.position,null,'gesture captured before selection intent cannot open later');
 await act(async()=>down(pointer));await act(async()=>up({...pointer,clientX:16}));assert.equal(f.position,null,'right drag remains pan');await act(async()=>down(pointer));await act(async()=>up(pointer));assert.ok(f.position);assert.deepEqual(f.calls,[]);
}));
test('actual App held callbacks stay inert after the entire composed owner unmounts',async()=>{
 let held,calls;await fixture(async f=>{await f.open();held=f.current.element.props.onAnnotate;calls=f.calls;});held();assert.deepEqual(calls,[]);
});
test('actual App routes the exact controller refs to one existing Search and only the intended annotation dock',()=>{
 const wanted=new Map();function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXElement'&&['GenomeSearch','WorkspaceSequenceDock','WorkspaceSequenceLens'].includes(node.openingElement.name?.name)){const name=node.openingElement.name.name;assert.equal(wanted.has(name),false);wanted.set(name,node.openingElement.attributes);}for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}visit(tree);
 const expression=(name,attribute)=>{const found=wanted.get(name)?.find(item=>item.name?.name===attribute)?.value?.expression;return found?source.slice(found.start,found.end):null;};
 assert.equal(expression('GenomeSearch','inputRef'),'contextMenuActions.searchRef');assert.equal(expression('WorkspaceSequenceDock','annotationFocusRequest'),'contextMenuActions.annotationFocusRequest');assert.equal(expression('WorkspaceSequenceDock','annotationInputRef'),'contextMenuActions.annotationRef');assert.equal(expression('WorkspaceSequenceLens','annotationFocusRequest'),null);assert.equal(expression('WorkspaceSequenceLens','annotationInputRef'),null);
});
test('actual App missing-work gate preserves hook order when the first verified workspace arrives',()=>fixture(async f=>{
 assert.equal(f.current,null);f.env.workRef.current=f.work;f.env.workspaceRoot.current=f.rootNode;await f.render({work:f.work});assert.ok(f.current.actions);await f.open();assert.ok(f.position);
},{boot:true}));
test('actual App intentional Close retains current return authority until the real deferred focus frame',()=>fixture(async f=>{
 await f.open();await act(async()=>f.find('Close context menu').props.onClick());assert.equal(f.position,null);await f.flush();assert.ok(f.doc.activeElement===f.invoker,'literal invoker must receive deferred close return');
},{deferredFocus:true}));
test('deferred Escape returns invoker but cannot reauthorize held command dispatch',()=>fixture(async f=>{
 await f.open();const held=f.current.element.props.onAnnotate;await act(async()=>f.menu.props.onKeyDown({key:'Escape',target:f.doc.activeElement,preventDefault(){},stopPropagation(){}}));assert.equal(f.position,null);await act(async()=>held());assert.deepEqual(f.calls,[]);await f.flush();assert.ok(f.doc.activeElement===f.invoker);
},{deferredFocus:true}));
for(const kind of ['user-focus','modal','source','new-popup'])test(`deferred context return respects newer ${kind}`,()=>fixture(async f=>{
 await f.open();await act(async()=>f.find('Close context menu').props.onClick());
 if(kind==='user-focus')await act(async()=>f.search.focus());if(kind==='modal')f.modal.intent();if(kind==='source')f.env.workRef.current={...f.work,state:{...f.state,chrom:'other'}};if(kind==='new-popup')await f.open();
 await f.flush();assert.ok(f.doc.activeElement!==f.invoker,'old return cannot steal newer ownership/focus');if(kind==='user-focus')assert.ok(f.doc.activeElement===f.search);if(kind==='new-popup')assert.ok(f.position);
},{deferredFocus:true}));
for(const kind of ['pointerdown','keydown','compositionstart','beforeinput','foreign-pointer'])test(`trusted ${kind} cancels deferred return even without a focus change`,()=>fixture(async f=>{
 await f.open();await act(async()=>f.find('Close context menu').props.onClick());await act(async()=>f.emit(kind==='foreign-pointer'?'pointerdown':kind,kind==='foreign-pointer'?{}:f.rootNode));await f.flush();assert.ok(f.doc.activeElement!==f.invoker,'physical intent without focusin must still cancel old return');
},{deferredFocus:true}));
test('actual App Tab prepares native focus at the literal invoker without preventing default or scheduling return',()=>fixture(async f=>{
 await f.open();let prevented=0;await act(async()=>f.menu.props.onKeyDown({key:'Tab',shiftKey:true,target:f.doc.activeElement,preventDefault(){prevented++;},stopPropagation(){}}));assert.equal(f.position,null);assert.equal(prevented,0);assert.ok(f.doc.activeElement===f.invoker,'native Tab must retain a connected sequential-focus anchor');await f.flush();assert.ok(f.doc.activeElement===f.invoker);
},{deferredFocus:true}));
test('retained Tab callback cannot focus through a newer popup or reentrant invoker handoff',()=>fixture(async f=>{
 await f.open();const held=f.current.element.props.onTab;await f.open();const count=f.focus.length;await act(async()=>held());assert.equal(f.focus.length,count);
 const old=f.position,original=f.invoker.focus;f.invoker.focus=()=>{original.call(f.invoker);f.current.actions.open({x:90,y:90,invoker:f.invoker});};await act(async()=>f.menu.props.onKeyDown({key:'Tab',target:f.doc.activeElement,preventDefault(){assert.fail('Tab stays native');},stopPropagation(){}}));assert.ok(f.position&&f.position!==old,'old Tab close cannot clear reentrant replacement');
},{deferredFocus:true}));

test('literal App Mac Control-context keeps original locus popup and nested text retains native menu ownership',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{platform:'MacIntel'}});try{await fixture(async f=>{const down=f.opener('onPointerDown'),context=f.opener('onContextMenu'),up=f.opener('onPointerUp'),pointer={button:0,ctrlKey:true,clientX:10,clientY:10,target:f.invoker,currentTarget:f.invoker,preventDefault(){this.defaultPrevented=true;}};await act(async()=>down({...pointer}));const event={...pointer};await act(async()=>context(event));assert.equal(event.defaultPrevented,true);assert.ok(f.position);assert.deepEqual(f.calls,[]);await act(async()=>up({...pointer}));assert.ok(f.position,'Subsequent pointerup cannot replace original context admission');await act(async()=>f.env.setContextMenu(null));const input={closest:()=>input},native={...pointer,target:input};await act(async()=>context(native));assert.equal(native.defaultPrevented,undefined);assert.equal(f.position,null);assert.deepEqual(f.calls,[]);});}finally{if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;}
});
