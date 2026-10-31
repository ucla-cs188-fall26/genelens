import {undoShortcutLabel} from '../shared/platform-shortcuts.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {Group} from 'three';
import * as ActualIcons from 'lucide-react';
class SvgHost extends Group{constructor(){super();this["aria-label"]="";}}
extend({Svg:SvgHost,Path:Group,Line:Group,Circle:Group,Rect:Group,Polyline:Group,Polygon:Group,Ellipse:Group});
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {workspaceMenuRoutes,createWorkspaceMenuCommandHandlers} from '../shared/workspace-menu-commands.js';
import {resolveWorkspaceCommand} from '../shared/workspace-command-registry.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let serial=0;
async function fixture(run,{actualIcons=false}={}){
 const key='__menuAvailabilityFixture',prior=globalThis[key],priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,host=createMountedNativeHost(),calls=[];let root;
 function adapt(node){if(!React.isValidElement(node))return node;const children=React.Children.map(node.props.children,adapt);return typeof node.type==='string'?host.create(node.type,node.props,children):React.cloneElement(node,{},children);}
 const iconRenders={};globalThis[key]={create:host.create,adapt,icons:ActualIcons,iconRenders};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const rebase=(source,url)=>source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>path==='lucide-react'?'const '+binding.replace(/[{}]/g,'').split(',').map(name=>actualIcons?name.trim()+'=React.forwardRef((props,ref)=>{const f=globalThis.'+key+';f.iconRenders.'+name.trim()+'=(f.iconRenders.'+name.trim()+'||0)+1;return React.createElement(f.icons.'+name.trim()+',{...props,ref});})':name.trim()+'=()=>null').join(',')+';':`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);
 try{
  const chromeURL=new URL('../src/StudioChrome.jsx',import.meta.url),chromeSource=rebase(await readFile(chromeURL,'utf8'),chromeURL)+`\nconst {create}=globalThis.${key};`,chrome=await transform(chromeSource,{loader:'jsx',format:'esm',jsxFactory:'create'}),chromeData='data:text/javascript;base64,'+Buffer.from(chrome.code).toString('base64');
  const url=new URL('../src/WorkspaceMenubar.jsx',import.meta.url);let source=await readFile(url,'utf8');const ast=parse(source,{sourceType:'module',plugins:['jsx']}),returns=[];
  for(const statement of ast.program.body){const fn=statement.type==='ExportDefaultDeclaration'?statement.declaration:statement;if(fn.type==='FunctionDeclaration'&&['WorkspaceMenubar','ResolvedMenuItem'].includes(fn.id.name))for(const item of fn.body.body)if(item.type==='ReturnStatement')returns.push(item.argument);}
  assert.equal(returns.length,2,'adapt only actual component output, not event handlers or metadata');for(const node of returns.sort((a,b)=>b.start-a.start))source=source.slice(0,node.start)+'adapt('+source.slice(node.start,node.end)+')'+source.slice(node.end);
  source=rebase(source,url).replace(JSON.stringify(new URL('./StudioChrome.jsx',url).href),JSON.stringify(chromeData));source+=`\nconst {adapt}=globalThis.${key};\nconst TestMenuIcons=typeof MenuIcons==="undefined"?{FilePlus}:MenuIcons;export {TestMenuIcons};`;const {code}=await transform(source,{loader:'jsx',format:'esm'}),{default:Menu,TestMenuIcons:LoadedIcons}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#menu-'+(++serial));
  const callbacks=Object.fromEntries([...new Set(workspaceMenuRoutes.map(route=>route.prop))].map(prop=>[prop,(...args)=>calls.push({prop,args})]));let context={canEdit:true,commandState:{}},props={...callbacks,replaying:false,conflictCount:0,peers:[{connectionId:'self',user:{id:'self',name:'Self'}},{connectionId:'peer',user:{id:'peer-A',name:'Peer A'}}],userId:'self',activeStrand:'+',theme:'dark',reducedMotion:false,nav:[['analysis',()=>null,'Design'],['training',()=>null,'Models'],['alphafold',()=>null,'Protein'],['research',()=>null,'Research']],busy:false};const handlers=createWorkspaceMenuCommandHandlers(callbacks);
  const resolve=(id,...args)=>{const result=resolveWorkspaceCommand(id,context,handlers);return id==='collaboration.follow'?{...result,checked:args[0]==='peer-A'}:result;};props.resolveCommand=resolve;
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(Menu,props)));};await render({});
  const all=()=>host.snapshot().children,buttons=()=>all().filter(node=>node.type==='button'),button=id=>buttons().find(node=>node.props['data-workspace-command']===id),click=async node=>act(async()=>node.props.onClick({preventDefault(){},stopPropagation(){}}));
  const renderIcon=async(props,ref)=>{await act(async()=>root.render(React.createElement(LoadedIcons.FilePlus,{...props,ref})));};
  await run({all,buttons,button,click,calls,render,renderIcon,iconRenders,setContext:value=>{context=value;},resolve});
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis[key];else globalThis[key]=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
test('every actual fixed and dynamic menu item uses shared ID metadata and preserves original arguments',()=>fixture(async f=>{
 const shellOnly=['workspace.menu','settings.open','view.evidence-controls'];
 assert.deepEqual(workspaceMenuRoutes.filter(route=>shellOnly.includes(route.id)).map(route=>route.id),shellOnly);
 assert.deepEqual(new Set(f.buttons().map(node=>node.props['data-workspace-command'])),new Set(workspaceMenuRoutes.filter(route=>!shellOnly.includes(route.id)).map(route=>route.id)));for(const id of shellOnly)assert.equal(f.button(id),undefined);assert.ok(f.all().some(node=>node.type==='details'&&node.props.className==='studio-menu'));assert.equal(f.all().some(node=>node.props.role==='menubar'||node.props.role==='menu'),false,'native disclosure pattern retained');
 for(const [id,expected]of [['edit.undo',{prop:'onUndo',args:[false]}],['annotate.pin',{prop:'onChooseTool',args:['pin']}],['models.open',{prop:'onActivatePanel',args:['training']}],['layout.studio',{prop:'onRequestLayout',args:['studio']}],['collaboration.follow',{prop:'onFollow',args:['peer-A']}]]){await f.click(f.button(id));assert.deepEqual(f.calls.at(-1),expected);}
 assert.equal(f.calls.length,5);assert.equal(f.button('collaboration.follow').props['aria-pressed'],true);
}));

test('actual shell popup covers its two non-menubar destinations through the existing invocation API',()=>{
 const calls=[],commands={resolve:id=>({id,enabled:true,label:id}),invoke:id=>calls.push(id)};
 return mountedChrome('WorkspaceMenuDialog',{commands,onClose:()=>{}},({all})=>{
  const destinations=all.filter(node=>node.type==='button'&&['settings.open','view.evidence-controls'].includes(node.props.children));assert.equal(destinations.length,2);
  for(const button of destinations)button.props.onClick();assert.deepEqual(calls,['settings.open','view.evidence-controls']);
 });
});
test('viewer replay items retain focusable unavailable reason and cannot invoke while inspection works',()=>fixture(async f=>{
 f.setContext({canEdit:false,readOnly:true,replaying:true,commandState:{'view.frame':{enabled:false,reason:'Wait for verified DNA.'},'layout.immersive':{checked:true}}});await f.render({});
 for(const id of ['edit.dna','edit.undo','annotate.pin','view.frame']){const button=f.button(id);assert.equal(button.props.disabled,undefined);assert.equal(button.props['aria-disabled'],true);assert.equal(button.props.tabIndex,undefined);const reason=f.all().find(node=>node.props.id===button.props['aria-describedby']);assert.ok(reason);assert.ok(reason.children[0].length>0);await f.click(button);}
 assert.deepEqual(f.calls,[]);assert.equal(f.button('layout.immersive').props['aria-pressed'],true);assert.equal(f.button('layout.studio').props['aria-pressed'],undefined);await f.click(f.button('history.open'));assert.equal(f.calls.at(-1).prop,'onActivatePanel');
}));
test('fresh committed reader denial blocks a retained rendered click and invalid wired reader fails closed',()=>fixture(async f=>{
 const old=f.button('edit.undo');f.setContext({canEdit:false});await f.click(old);assert.deepEqual(f.calls,[]);
 await f.render({resolveCommand:null});assert.ok(f.buttons().every(node=>node.props['aria-disabled']===true));await f.click(f.button('history.open'));assert.deepEqual(f.calls,[]);
}));
test('absent resolver keeps old caller callbacks and busy annotation behavior',()=>fixture(async f=>{
 await f.render({resolveCommand:undefined,busy:true});assert.equal(f.button('annotate.pin').props.disabled,true);assert.equal(f.button('history.open').props['aria-disabled'],undefined);await f.click(f.button('edit.undo'));assert.deepEqual(f.calls,[{prop:'onUndo',args:[false]}]);
}));
test('dynamic peer arguments resolve independently and declared false checked state remains false',()=>fixture(async f=>{
 f.setContext({canEdit:true,commandState:{'view.motion':{checked:false}}});await f.render({peers:[{connectionId:'a',user:{id:'peer-A',name:'Peer A'}},{connectionId:'b',user:{id:'peer-B',name:'Peer B'}}],resolveCommand:(id,...args)=>{const result=f.resolve(id,...args);return id==='collaboration.follow'&&args[0]==='peer-B'?{...result,enabled:false,disabledReason:'This collaborator is no longer available.'}:result;}});
 const peers=f.buttons().filter(node=>node.props['data-workspace-command']==='collaboration.follow');assert.equal(peers.length,2);assert.equal(peers[0].props['aria-disabled'],false);assert.equal(peers[0].props['aria-pressed'],true);assert.equal(peers[1].props['aria-disabled'],true);assert.equal(peers[1].props['aria-pressed'],false);assert.equal(f.button('view.motion').props['aria-pressed'],false);
 await f.click(peers[1]);assert.deepEqual(f.calls,[]);await f.click(peers[0]);assert.deepEqual(f.calls,[{prop:'onFollow',args:['peer-A']}]);
}));

test('render metadata and committed click admission remain separate at the actual menu boundary',()=>fixture(async f=>{
 await f.render({readCommand:id=>({id,enabled:false,disabledReason:'Retired owner'})});
 const frame=f.button('view.frame');assert.equal(frame.props['aria-disabled'],false,'render uses current presentation metadata');
 await f.click(frame);assert.deepEqual(f.calls,[],'committed admission can reject a retained rendered item');
}));

test('same current recovery route names all recovery and labels only the actual server-conflict count',()=>fixture(async f=>{
 for(const [count,label]of [[0,'Recovery & conflicts (0 server conflicts)'],[1,'Recovery & conflicts (1 server conflict)'],[3,'Recovery & conflicts (3 server conflicts)'],[undefined,'Recovery & conflicts (server conflict count unavailable)']]){await f.render({conflictCount:count});assert.equal(f.button('recovery.open').children[0],label);}
 f.setContext({canEdit:false,readOnly:true,replaying:true});await f.render({conflictCount:0});const recovery=f.button('recovery.open');assert.equal(recovery.props['aria-disabled'],false);assert.deepEqual(f.calls,[]);const event={preventDefault(){},stopPropagation(){}};await act(async()=>recovery.props.onClick(event));assert.deepEqual(f.calls,[{prop:'onConflicts',args:[event]}]);f.setContext({commandState:{'recovery.open':{enabled:false,reason:'This workspace interaction retired.'}}});await f.click(recovery);assert.equal(f.calls.length,1);
}));

test('actual Edit hints use the current platform labels while original undo and redo callbacks stay exact',()=>fixture(async f=>{
 assert.equal(f.button('edit.undo').children[0],'Undo my last change '+undoShortcutLabel());assert.equal(f.button('edit.redo').children[0],'Redo my change '+undoShortcutLabel(true));await f.click(f.button('edit.undo'));await f.click(f.button('edit.redo'));assert.deepEqual(f.calls,[{prop:'onUndo',args:[false]},{prop:'onUndo',args:[true]}]);
}));


test('actual menu stable SVG leaves skip neutral rerenders while checked state and guarded handlers update',()=>fixture(async f=>{
 const before={...f.iconRenders};assert.ok(before.FilePlus>0);
 await f.render({conflictCount:1});assert.deepEqual(f.iconRenders,before,'unchanged actual lucide icon props must not reconstruct SVG leaves');
 f.setContext({canEdit:false,readOnly:true,commandState:{'view.theme':{checked:true}}});
 await f.render({theme:'light',replaying:true});assert.deepEqual(f.iconRenders,before);assert.equal(f.button('edit.dna').props['aria-disabled'],true);assert.equal(f.button('view.theme').props['aria-pressed'],true);
 await f.click(f.button('edit.dna'));assert.deepEqual(f.calls,[]);
 await f.render({readCommand:id=>({id,enabled:false,disabledReason:'Retired owner'})});await f.click(f.button('view.frame'));assert.deepEqual(f.calls,[],'icon memo cannot bypass current owner admission');
 },{actualIcons:true}));


test('actual memoized lucide leaf preserves dynamic SVG props forwarded refs and current callbacks',()=>fixture(async f=>{
 let current=null,next=null;const firstRef=value=>{current=value;},nextRef=value=>{next=value;},calls=[];
 const props={size:14,color:'red',strokeWidth:2,'aria-label':'first',onClick:()=>calls.push('first')};
 await f.renderIcon(props,firstRef);const node=current,count=f.iconRenders.FilePlus;assert.ok(node);assert.equal(node.width,14);assert.equal(node.stroke,'red');assert.equal(node.__r3f.props['aria-label'],'first');
 await f.renderIcon({...props},firstRef);assert.equal(f.iconRenders.FilePlus,count,'all equal icon props bail out');
 await f.renderIcon({...props,size:20,color:'blue',strokeWidth:3,'aria-label':'second',onClick:()=>calls.push('second')},firstRef);assert.equal(f.iconRenders.FilePlus,count+1);assert.equal(current,node);assert.equal(node.width,20);assert.equal(node.stroke,'blue');assert.equal(node.strokeWidth,3);assert.equal(node.__r3f.props['aria-label'],'second');node.__r3f.handlers.onClick({});assert.deepEqual(calls,['second']);
 const changed={size:20,color:'blue',strokeWidth:3,'aria-label':'second',onClick:node.__r3f.handlers.onClick};await f.renderIcon(changed,nextRef);assert.equal(current,null);assert.equal(next,node,'ref replacement forwards to the same actual SVG host');
 },{actualIcons:true}));

test('actual Tools Models entry uses current App family name and keeps its original training destination',()=>fixture(async f=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let model;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='nav'&&node.init?.type==='ArrayExpression')model=node.init.elements.find(row=>row.elements[0]?.value==='training');for(const [key,value]of Object.entries(node))if(key!=='loc'&&value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}
 visit(ast);assert.ok(model);const label=model.elements[2].value;await f.render({nav:[['training',()=>null,label]]});const button=f.button('models.open');assert.ok(button);
 function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node==='string'||typeof node==='number')return String(node);if(Array.isArray(node))return node.map(text).join('');return text(node.children??node.props?.children);}
 assert.equal(text(button),'Models');await f.click(button);assert.deepEqual(f.calls.at(-1),{prop:'onActivatePanel',args:['training']});
}));
