import test from 'node:test';
import {createWorkspaceScience} from '../src/workspace-science.js';
import {initialState,applyAction} from '../shared/model.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';
const require=createRequire(import.meta.url);
async function production(name){
 let source=await readFile(new URL(`../src/${name}.jsx`,import.meta.url),'utf8');
 source=source.replace("import SliderPrecisionControl from './SliderPrecisionControl.jsx';",'const SliderPrecisionControl="test-precision";').replace(/from 'react'/,`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace(/import \{([^}]+)\} from 'lucide-react';/g,(_,names)=>'const '+names.split(',').map(name=>`${name.trim()}=${JSON.stringify('test-'+name.trim())}`).join(',')+';')
 .replace("import WindowResize from './PersistedWindowResize.jsx';",'const WindowResize="test-resize";')
 .replace("import NamedVersionControls from './NamedVersionControls.jsx';",'const NamedVersionControls="test-named-versions";')
 .replace("from './scientific-destination-context.js'",`from ${JSON.stringify(new URL('../src/scientific-destination-context.js',import.meta.url).href)}`)
 .replace(/const OptimizationPanel=lazy\([\s\S]*?AlphaFoldPanel=lazy\([^;]+;/,'const OptimizationPanel="test-optimization",TrainingPanel="test-training",ResearchPanel="test-research",AlphaFoldPanel="test-alphafold";');
 if(name==='ScientificToolDrawer')source+='\nconst drawerCreate=(...args)=>globalThis.__playbackDrawerCreate(...args);';
 const {code}=await transform(source,{loader:'jsx',format:'esm',...(name==='ScientificToolDrawer'?{jsxFactory:'drawerCreate'}:{})});
 return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default;
}
const Drawer=await production('ScientificToolDrawer'),Playback=await production('HistoricalPlaybackControls'),Versions=await production('NamedVersionControls');
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}
// Mount the real Drawer and provider/hooks. Capture its actual JSX tree before
// the native-only host translation so original keys/props/fallbacks stay testable.
async function drawerTree(props){
 const prior=globalThis.__playbackDrawerCreate,priorAct=globalThis.IS_REACT_ACT_ENVIRONMENT,host=createMountedNativeHost(),originals=new WeakMap();let tree,root;
 const original=value=>Array.isArray(value)?value.map(original):value&&typeof value==='object'?(originals.get(value)||value):value;
 globalThis.__playbackDrawerCreate=(type,properties,...children)=>{const element=host.create(type,properties,...children);tree=React.createElement(type,properties,...children.map(original));originals.set(element,tree);return element;};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 try{const canvas={width:20,height:20};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Drawer,props)));assert.equal(typeof tree.type,'function','real scientific destination provider wraps drawer');return tree.props.children;}
 finally{if(root)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.__playbackDrawerCreate;else globalThis.__playbackDrawerCreate=prior;if(priorAct===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=priorAct;}
}
function attribute(name){
 const start=app.indexOf('<ScientificToolDrawer '),token=name+'={',position=app.indexOf(token,start);assert.ok(position>start);
 let depth=1,quote=null,index=position+token.length;
 for(;index<app.length;index++){
  const char=app[index];if(quote){if(char==='\\'){index++;continue;}if(char===quote)quote=null;continue;}
  if(['"',"'",'`'].includes(char)){quote=char;continue;}if(char==='{')depth++;if(char==='}'&&!--depth)break;
 }
 return app.slice(position+token.length,index);
}
function callback(name,environment){const expression=attribute(name);if(expression==='inspectRun'||expression==='showGuides')return createWorkspaceScience({loadGeneration:{current:0},...environment})[expression];return Function(...Object.keys(environment),`return (${expression});`)(...Object.values(environment));}

test('production scientific drawer keeps hidden host, panel-specific keys/props and permissions',async()=>{
 const onError=()=>{},onClose=()=>{},panelState={sequence:'ACGT'},panelWorkspace={id:'w',state:panelState},snapshot={key:'historical',revision:3},historyToken={eventCount:7,headEventId:'last'};
 const callbacks=Object.fromEntries(['onCreateSequence','onRecord','onInspectRun','onPublishSimulation','onInputIntent','onFocus','onApplyProposal','onCreateProposal','onAnnotate','onShowGuides'].map(name=>[name,()=>{}]));
 for(const [readOnly,mutationsAllowed,key] of [[false,true,'live-w'],[false,false,'live-w'],[true,true,'historical']])for(const [shownPanel,type,fallback] of [['alphafold','test-alphafold','Loading Protein tools…'],['research','test-research','Loading research prototypes…'],['training','test-training','Loading Models…'],['analysis','test-optimization','Loading optimization studio…']]){
  const props={open:false,toolsWidth:650,shownPanel,onClose,keyedPanelIdentity:key,replaySnapshot:readOnly?snapshot:null,mutationsAllowed,readOnly,panelWorkspace,panelState,workspaceId:'w',workspaceRevision:9,replayRevision:readOnly?3:null,historyToken,selection:{start:1,end:2},importedSourceTracks:[{id:'gene'}],transcript:{id:'tx'},onError,...callbacks};
  const tree=await drawerTree(props),all=nodes(tree),panel=all.find(node=>node.type===type);
  assert.equal(tree.type,'div');assert.equal(tree.props.className,'tool-drawer');assert.equal(tree.props.hidden,true);assert.ok(panel,'hidden drawer retains selected panel');
  assert.deepEqual(all.find(node=>node.type==='test-resize').props,{label:'tool panel',minWidth:320,maxWidth:1000,anchoredRight:true,persistedWidth:650});assert.equal(all.find(node=>node.props?.['aria-label']==='Close tool panel').props.onClick,onClose);
  const suspense=all.find(node=>node.type===Symbol.for('react.suspense'));assert.equal(text(suspense.props.fallback),fallback);
  assert.equal(panel.props.readOnly,readOnly);assert.equal(panel.props.mutationsAllowed,mutationsAllowed);assert.equal(panel.props.onError,onError);
  if(['alphafold','training'].includes(shownPanel)){assert.equal(panel.key,key);assert.equal(panel.props.work,panelWorkspace);assert.equal(panel.props.replaySnapshot,props.replaySnapshot);assert.equal(panel.props.onCreate,callbacks.onCreateSequence);}
  else{assert.equal(panel.key,null);assert.equal(panel.props.state,panelState);assert.equal(panel.props.workspaceId,'w');assert.equal(panel.props.replayRevision,props.replayRevision);assert.equal(panel.props.onRecord,callbacks.onRecord);assert.equal(panel.props.onInspectRun,callbacks.onInspectRun);assert.equal(panel.props.onFocus,callbacks.onFocus);assert.equal(panel.props.onInputIntent,callbacks.onInputIntent);}
  if(shownPanel==='alphafold'){assert.equal(panel.props.proteinContext,props.transcript);assert.equal(panel.props.structureEnabled,true);}
  if(shownPanel==='research')assert.equal(panel.props.onPublishSimulation,callbacks.onPublishSimulation);
  if(shownPanel==='analysis'){assert.equal(panel.props.historyToken,historyToken);assert.equal(panel.props.workspaceRevision,9);assert.equal(panel.props.selection,props.selection);assert.equal(panel.props.importedSourceTracks,props.importedSourceTracks);assert.equal(panel.props.transcript,props.transcript);for(const name of ['onApplyProposal','onCreateProposal','onAnnotate','onShowGuides'])assert.equal(panel.props[name],callbacks[name]);}
 }
 assert.ok(!nodes(await drawerTree({open:true,shownPanel:'explore'})).some(n=>n.type===Symbol.for('react.suspense')));
});

test('production playback and shared named-version controls preserve controlled props and handlers',()=>{
 const callbacks=Object.fromEntries(['onTogglePlaying','onRevisionChange','onSpeedChange','onRestore','onReturnLive','onBookmarkNameChange','onSaveBookmark','onSelectBookmark'].map(name=>[name,()=>{}]));
 const bookmarks=[{id:'b',label:'Checkpoint',revision:3}],props={shownPanel:'analysis',historyIndex:3,headRevision:9,playing:false,speed:20,readOnly:true,bookmarkName:'Name',bookmarks,...callbacks},tree=Playback(props),all=nodes(tree);
 assert.equal(tree.props.role,'region');assert.equal(tree.props['aria-label'],'Historical playback');assert.ok(text(tree).includes('Recorded analysis panel · Revision 3 of 9'));
 const slider=all.find(n=>n.props?.['aria-label']==='History revision');assert.deepEqual({min:slider.props.min,max:slider.props.max,value:slider.props.value,onChange:slider.props.onChange},{min:'0',max:9,value:3,onChange:callbacks.onRevisionChange});
 const speed=all.find(n=>n.type==='select');assert.equal(speed.props.value,20);assert.equal(speed.props.onChange,callbacks.onSpeedChange);assert.deepEqual(speed.props.children.map(n=>n.key),['1','5','20','100']);
 assert.equal(all.find(n=>n.type==='button'&&text(n)==='Restore this version').props.disabled,true);assert.equal(all.find(n=>n.type==='button'&&text(n)==='Return to live').props.onClick,callbacks.onReturnLive);
 const named=all.find(n=>n.type==='test-named-versions');assert.deepEqual(named.props,{name:'Name',readOnly:true,bookmarks,onNameChange:callbacks.onBookmarkNameChange,onSave:callbacks.onSaveBookmark,onSelectRevision:callbacks.onSelectBookmark});
 const calls=[],save=()=>calls.push('save'),change=()=>{};
 for(const [name,readOnly,disabled] of [['',false,true],['  ',false,true],['Good',true,true],['Good',false,false]]){
  const version=Versions({name,readOnly,bookmarks,onNameChange:change,onSave:save,onSelectRevision:revision=>calls.push(revision)}),items=nodes(version);
  assert.equal(version.props.className,'named-versions');assert.equal(items.find(n=>n.type==='input').props.maxLength,120);assert.equal(items.find(n=>n.type==='input').props.onChange,change);assert.equal(items.find(n=>n.type==='button').props.disabled,disabled);assert.equal(items.find(n=>n.type==='button').props.onClick,save);
  const bookmark=items.find(n=>n.key==='b');assert.ok(text(bookmark).includes('Checkpoint · r3'));bookmark.props.onClick();
 }
 assert.deepEqual(calls,[3,3,3,3]);
});

test('App scientific callbacks retain live workspace guard, original sequencing and source rejection',async()=>{
 const workRef={current:{id:'A'}},inspections=[],environmentFor=work=>({work,user:{id:'u'},statusIdentity:{current:{userId:'u'}},workRef,setActiveAnalysis:value=>inspections.push(value)}),inspect=callback('onInspectRun',environmentFor(workRef.current));inspect({workspaceId:'A'},'first');workRef.current={id:'B'};inspect({workspaceId:'A'},'stale');inspect({workspaceId:'B'},'retained A cannot adopt B');assert.deepEqual(inspections.map(value=>value.result),['first']);callback('onInspectRun',environmentFor(workRef.current))({workspaceId:'B'},'second');assert.deepEqual(inspections.map(value=>value.result),['first','second']);
 assert.match(app,/onPublishSimulation=\{publishSimulation\}/);
 const creation=await readFile(new URL('../src/workspace-creation.js',import.meta.url),'utf8'),calls=[],publishStart=creation.indexOf('  async function publishSimulation('),publishEnd=creation.indexOf('  async function openSequenceProposal(',publishStart);assert.ok(publishStart>=0&&publishEnd>publishStart);
 const intent={actor:'u',workspaceId:'A'},environment={historyIndex:null,beginDocumentSubmission:()=>intent,releaseDocumentSubmission:()=>{},prepareCreatedDocument:async(owner,options)=>{calls.push(['prepare',owner,options]);return {id:'copy'};},finishDocumentCreation:async(...args)=>{calls.push(['finish',...args]);return true;},activatePanel:id=>calls.push(['panel',id]),fail:message=>{throw Error(message);}};
 const publish=Function(...Object.keys(environment),`${creation.slice(publishStart,publishEnd)};return publishSimulation;`)(...Object.values(environment)),payload={name:'Simulation',focus:{start0:10,end0:20}};
 await publish(payload);assert.deepEqual(calls.map(call=>call[0]),['prepare','finish','panel']);assert.equal(calls[0][1],intent);assert.deepEqual(calls[0][2].load,payload);assert.deepEqual(calls[0][2].view,{center:15,span:72,sceneLevel:'sequence'});assert.equal(calls[1][1],intent);assert.deepEqual(calls[1][2],{id:'copy'});assert.deepEqual(calls[1][4],{closeModal:false});
 async function guides(location,input){
  const effects=[],actor='u',source=applyAction(initialState(),{type:'load',payload:{genome:location.genome,chrom:location.chrom,start:location.start,sequence:'A'.repeat(location.end-location.start),source:'SIMULATED fixture',tracks:[]}}),work={id:'A',owner:actor,members:[actor],roles:{[actor]:'editor'},revision:0,events:[],state:source},workRef={current:work},loadGeneration={current:0};
  const loadRegion=async(genome,chrom,start,end,span,onLoaded)=>{effects.push(['load',genome,chrom,start,end,span]);assert.equal(typeof onLoaded,'function','Actual guide action must receive the loader-owned continuation');const event={id:'fixture-load',type:'load',userId:actor,revision:1,payload:{genome,chrom,start,sequence:'A'.repeat(end-start),source:'SIMULATED fixture',tracks:[]}},workspace={...work,id:'loaded-fixture',revision:1,events:[event],state:applyAction(initialState(),event)},generation=++loadGeneration.current;workRef.current=workspace;onLoaded(Object.freeze({workspace,generation,isCurrent:()=>workRef.current===workspace&&loadGeneration.current===generation}));return true;};
  const show=callback('onShowGuides',{work,user:{id:actor},state:source,historyIndex:null,readCommittedHistory:()=>null,readOnlyProject:false,workRef,statusIdentity:{current:{userId:actor}},loadGeneration,fail:value=>effects.push(['error',value]),loadRegion,action:async(...args)=>effects.push(args),setPanel:panel=>effects.push(['panel',panel])});await show(input);return effects;
 }
 const local=await guides({genome:'custom',chrom:'c',start:0,end:100},[{chrom:'c',position:10}]);assert.deepEqual(local.map(call=>call[0]),['view','overlay','panel']);assert.equal(local[0][1].center,21);
 const rejected=await guides({genome:'custom',chrom:'c',start:0,end:20},[{position:100}]);assert.equal(rejected.length,1);assert.match(rejected[0][1],/outside the custom/);
 const reference=await guides({genome:'hg38',chrom:'chr1',start:0,end:20},[{chrom:'chr2',position:100}]);assert.deepEqual(reference.map(call=>call[0]),['load','view','overlay','panel']);assert.deepEqual(reference[0],['load','hg38','chr2',70,200,72]);
 const missing=await guides({genome:'hg38',chrom:'chr1',start:0,end:20},[]);assert.equal(missing.length,1);assert.match(missing[0][1],/genomic positions/);
});

test('App playback/bookmark callbacks retain write order and original head/history ownership',async()=>{
 const revision=await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8'),start=revision.indexOf('  async function saveNamedVersion()'),end=revision.lastIndexOf('\n  return {'),body=revision.slice(start,end),calls=[];
 const environment={bookmarkName:'  Named  ',historyIndex:3,work:{revision:9},action:async(...args)=>calls.push(['action',...args]),setBookmarkName:name=>calls.push(['name',name]),setNotice:notice=>calls.push(['notice',notice]),setPlaying:value=>calls.push(['playing',value]),setHistoryIndex:value=>calls.push(['history',value])};
 environment.work.id='A';Object.assign(environment,{isCurrentInteraction:()=>true,bookmarkNameIntent:{current:0},bookmarkRenderIntent:0,user:{id:'u'},workRef:{current:environment.work},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:3}}});
 const handlers=Function(...Object.keys(environment),`${body};return {saveNamedVersion,selectNamedVersion};`)(...Object.values(environment));await handlers.saveNamedVersion();handlers.selectNamedVersion(7);
 assert.deepEqual(calls,[['action','bookmark',{label:'Named',revision:3},true],['name',''],['notice','Named version saved.'],['playing',false],['history',7]]);
 assert.match(app,/historyIndex !== null && <HistoricalPlaybackControls/);assert.match(app,/onRevisionChange=\{e=>\{setPlaying\(false\);setHistoryIndex\(Number\(e\.target\.value\)\);\}\}/);assert.match(app,/onReturnLive=\{\(\)=>\{setPlaying\(false\);setHistoryIndex\(null\);\}\}/);
 assert.match(app,/keyedPanelIdentity=\{historyIndex===null\?'live-'\+work\.id:historyPosition\(work,historyIndex\)\.key\}/);assert.match(app,/panelWorkspace=\{\{\.\.\.work,state:historyIndex===null\?work\.state:state\}\} panelState=\{historyIndex===null\?work\.state:state\}/);
 assert.equal((app.match(/onSaveBookmark=\{saveNamedVersion\}|onSave=\{saveNamedVersion\}/g)||[]).length,2);
});

test('production drawer omitted inspection props preserve legacy controls while explicit null stays fail-closed',async()=>{
 for(const [shownPanel,type,file]of [['analysis','test-optimization','OptimizationPanel'],['research','test-research','ResearchPanel']]){
  const original=await readFile(new URL(`../src/${file}.jsx`,import.meta.url),'utf8'),expression=original.match(/const ownedInspectionRequired=([^;]+);/)[1],required=Function('recordedInspection','requireOwnedInspection',`return (${expression});`);
  for(const [extra,expectedCapability,expectedRequired]of [[{},undefined,false],[{recordedInspections:null},null,true],[{requireOwnedInspection:true},undefined,true]]){
   const tree=await drawerTree({open:true,shownPanel,workspaceId:'w',annotationUserId:'u',panelState:{sequence:'ACGT'},...extra}),panel=nodes(tree).find(node=>node.type===type);
   assert.equal(panel.props.recordedInspection,expectedCapability,'actual optional prop forwarding');assert.equal(required(panel.props.recordedInspection,panel.props.requireOwnedInspection),expectedRequired,'actual original panel policy receives the intended omission/null distinction');
  }
 }
});
