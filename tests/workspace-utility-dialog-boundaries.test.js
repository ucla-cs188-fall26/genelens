import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {mountOrdinarySurfaceFixture} from './helpers/ordinary-surface-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {initialState,applyAction} from '../shared/model.js';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
import {createWorkspaceMenuCommandHandlers} from '../shared/workspace-menu-commands.js';
import {dispatchWorkspaceCommand} from '../shared/workspace-command-registry.js';
const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 if(name==='LayoutArrangementDialog'){const child=await actualJsxCompiler()(new URL('../src/LegacyLayoutReview.jsx',import.meta.url));source=source.replace("import LegacyLayoutReview from './LegacyLayoutReview.jsx';",'import LegacyLayoutReview from '+JSON.stringify(child)+';');}
 source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-modal";')
 .replace("import {FeatureList} from './FeatureList.jsx';",'const FeatureList="test-features";')
 .replace("import LayoutArrangement from './LayoutArrangement.jsx';",'const LayoutArrangement="test-arrangement";');
 const {code}=await transform(source,{loader:'jsx',format:'esm'});return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Features=await production('FeatureListDialog'),Arrangement=await production('LayoutArrangementDialog');
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}

test('mounted production command palette retains canonical modal ownership, legacy choices/stable keys and delegation',async()=>{
 const calls=[],close=()=>{},props={onClose:close,onTutorial:()=>calls.push(['tutorial']),onLayout:name=>calls.push(['layout',name]),onSearch:()=>calls.push(['search']),onBrowser:()=>calls.push(['browser']),onAnnotations:()=>calls.push(['annotations'])},host=createMountedNativeHost(),prior=globalThis.__utilityPalette,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,keys=new Map();let root;
 const env={create:(type,properties,...children)=>{if(type==='div'&&properties?.className==='command-result')keys.set(children[0].props['aria-label'],properties.key);return host.create(type,properties,...children);}};globalThis.__utilityPalette=env;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{
  const url=new URL('../src/CommandPaletteDialog.jsx',import.meta.url);let source=await readFile(url,'utf8');assert.match(source,/import Modal from '\.\/WorkspaceModal\.jsx'/,'actual palette still delegates to canonical modal');
  source=source.replace(/import\s+([\s\S]*?)\s+from\s+(['"])([^'"]+)\2\s*;/g,(full,binding,quote,path)=>path==='./WorkspaceModal.jsx'?'function Modal(props){globalThis.__utilityPalette.modal=props;return React.createElement(React.Fragment,null,props.children);}':`import ${binding} from ${JSON.stringify(path.startsWith('.')?new URL(path,url).href:pathToFileURL(require.resolve(path)).href)};`);source+='\nconst {create}=globalThis.__utilityPalette;';
  const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'create'}),{default:Palette}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#utility-mounted');
  const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Palette,props)));
  assert.equal(env.modal.title,'Command palette');assert.equal(env.modal.onClose,close);assert.ok(host.snapshot().children.some(node=>node.props.className==='command-list'));
  const labels=['Personalized tutorial','Switch to Studio','Switch to Immersive','Search genome','Open conventional sequence browser','Manage annotations'],ids=['help.tutorial','layout.studio','layout.immersive','view.search','view.dock','annotations.open'];
  for(const [index,label]of labels.entries()){const button=host.snapshot().children.find(node=>node.type==='button'&&node.props['aria-label']===label);assert.ok(button,label);assert.equal(button.props['aria-disabled'],false);assert.equal(keys.get(label),ids[index],'stable registry identity replaces old presentation-only array keys');await act(async()=>button.props.onClick());}
  assert.deepEqual(calls,[['tutorial'],['layout','studio'],['layout','immersive'],['search'],['browser'],['annotations']]);env.modal.onClose();assert.equal(env.modal.onClose,close);
 }finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.__utilityPalette;else globalThis.__utilityPalette=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
});

test('production feature list dialog preserves canonical data/view/selection callback ownership',()=>{
 const data={tracks:[{id:'gene'}]},view={center:100,span:20},select=()=>{},close=()=>{},tree=Features({data,view,onSelect:select,onClose:close});
 assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,'Genomic evidence records');assert.equal(tree.props.onClose,close);assert.equal(tree.props.children.type,'test-features');assert.deepEqual(tree.props.children.props,{data,view,onSelect:select});assert.equal(tree.key,null);assert.equal(tree.props.children.key,null);
});

test('production layout arrangement dialog retains local presentation model and existing context-facing child',()=>{
 const presentation={dockOpen:true,tracksOpen:false},change=()=>{},close=()=>{},draftOwner={},draftOpening={},isCurrentDraft=()=>false;
 for(const layout of ['studio','immersive']){const tree=Arrangement({layout,presentation,onChange:change,onClose:close,draftOwner,draftOpening,isCurrentDraft});assert.equal(tree.type,'test-modal');assert.equal(tree.props.title,`Arrange ${layout} layout`);assert.equal(tree.props.onClose,close);const children=[tree.props.children].flat(Infinity),arrangement=children.find(child=>child?.type==='test-arrangement'),review=children.find(child=>typeof child?.type==='function');assert.ok(review,'actual legacy review child is compiled');assert.deepEqual(review.props,{migration:undefined,onCopy:undefined,onKeep:undefined});assert.equal(arrangement.type,'test-arrangement');assert.deepEqual(arrangement.props,{layout,presentation,onChange:change,draftOwner,draftOpening,isCurrentDraft});assert.equal(tree.key,null);}
});

test('App retains command destination focus/order, feature-select-before-close and local-only layout setter',async t=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 function expression(component,name){const scope=app.indexOf('<'+component+' '),token=name+'={',position=app.indexOf(token,scope);assert.ok(scope>=0&&position>scope);let depth=1,quote=null,index=position+token.length;for(;index<app.length;index++){const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;}return app.slice(position+token.length,index);}
 const ast=require('@babel/parser').parse(app,{sourceType:'module',plugins:['jsx']}),declarations=new Map(),assignments=[];
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name)declarations.set(node.id.name,node);if(node.type==='CallExpression'&&node.callee?.object?.name==='Object'&&node.callee?.property?.name==='assign'&&node.arguments[0]?.name==='commandHandlers')assignments.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(visit):visit(value);}visit(ast);
 const calls=[],frames=[];let current=true;
 const environment={setModal:value=>calls.push(['modal',value]),openTutorial:()=>calls.push(['tutorial']),requestLayout:name=>calls.push(['layout',name]),setDockOpen:value=>calls.push(['dock',value]),requestAnimationFrame:callback=>frames.push(callback),isCommandOwnerCurrent:()=>current,document:{querySelector:selector=>{calls.push(['selector',selector]);return {focus:()=>calls.push(['focus'])};}}};
 const fallback=new Proxy(environment,{has:()=>true,get:(target,key)=>key===Symbol.unscopables?undefined:key in target?target[key]:()=>{}}),evaluate=node=>Function('environment',`with(environment){return (${app.slice(node.start,node.end)});}`)(fallback);
 const commandHandlers=createWorkspaceMenuCommandHandlers(evaluate(declarations.get('menuCallbacks').init));
 assert.equal(assignments.length,1);Object.assign(commandHandlers,evaluate(assignments[0].arguments[1]));
 const options=declarations.get('workspaceCommands').init.arguments[0],wrapper=options.properties.find(node=>node.key.name==='handlers').value;
 let retiredFocus=0;
 const ordinarySurfaces=await mountOrdinarySurfaceFixture(t);
 const handlers=Function('commandHandlers','modal','setModal','retireScientificDestination','ordinarySurfaces',`return (${app.slice(wrapper.start,wrapper.end)});`)(commandHandlers,'commands',environment.setModal,()=>{retiredFocus++;},ordinarySurfaces),context={ownerToken:{},canEdit:true};
 const command=id=>{const result=dispatchWorkspaceCommand(id,{expectedOwner:context.ownerToken,readContext:()=>context,readHandlers:()=>handlers});assert.equal(result.executed,true,id);};
 command('help.tutorial');assert.deepEqual(calls,[['modal',null],['tutorial']]);calls.length=0;
 command('layout.immersive');assert.deepEqual(calls,[['modal',null],['layout','immersive']]);calls.length=0;
 command('view.search');assert.deepEqual(calls,[['modal',null]],'close palette before delayed destination focus');frames.shift()();assert.deepEqual(calls,[['modal',null],['selector','[aria-label="Search genome"]'],['focus']]);calls.length=0;
 command('view.search');current=false;frames.shift()();assert.deepEqual(calls,[['modal',null]],'retired owner cannot take delayed focus');current=true;calls.length=0;
 command('view.dock');assert.deepEqual(calls,[['modal',null],['dock',true]]);calls.length=0;
 command('annotations.open');assert.deepEqual(calls,[['modal',null],['modal','annotations']]);calls.length=0;
 assert.equal(retiredFocus,6,'each dispatched command retires prior pending scientific focus');
 const selected={id:'feature'},state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:0,sequence:'ACGT'}}),work={id:'A',state,revision:0,events:[]},workRef={current:work};
 const evidenceRecordCommands=createEvidenceRecordCommands({work,user:{id:'u'},historyIndex:null,documentState:state,displayState:state,workRef,statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,selectFeature:feature=>{calls.push(['select',feature]);return true;}});
 const select=Function('evidenceRecordCommands','setModal','return ('+expression('FeatureListDialog','onSelect')+');')(evidenceRecordCommands,value=>calls.push(['modal',value]));select(selected);assert.deepEqual(calls,[['select',selected],['modal',null]]);calls.length=0;workRef.current={...work,id:'B'};select(selected);assert.deepEqual(calls,[],'a retired selection cannot close another owner modal');
 assert.match(app,/modal === 'commands' && <CommandPaletteDialog/);assert.match(app,/modal === "features" && <FeatureListDialog data=\{\{\.\.\.trackData,overlays:state\.overlays\}\} view=\{shownView\}/);assert.match(app,/modal === 'layout-arrangement' && <SettingsDestinationProvider[^>]+><LayoutArrangementDialog[^>]* layout=\{layout\} presentation=\{presentation\} onChange=\{setPresentation\}/);
});
