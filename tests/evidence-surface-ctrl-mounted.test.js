import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createEvidenceRecordCommands} from '../src/workspace-evidence-record-commands.js';
import {createMountedAnnotationPresenter} from './helpers/mounted-annotation-presenter.js';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {createProjectionTestScheduler} from './helpers/projection-scheduler.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
const contextPath=new URL('../src/ScenePresentationContext.jsx',import.meta.url);
let contextSource=await readFile(contextPath,'utf8');
contextSource=contextSource.replace("import {Html as DreiHtml} from '@react-three/drei';",'const DreiHtml=()=>null;').replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,contextPath).href:pathToFileURL(require.resolve(specifier)).href)}`);
const canonicalContextURL='data:text/javascript;base64,'+Buffer.from((await transform(contextSource,{loader:'jsx',format:'esm'})).code).toString('base64');
const overflowPath=new URL('../src/SceneOverflowChoice.jsx',import.meta.url);
const overflowSource=(await readFile(overflowPath,'utf8')).replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('.')?new URL(specifier,overflowPath).href:pathToFileURL(require.resolve(specifier)).href)}`);
const actualOverflowURL='data:text/javascript;base64,'+Buffer.from((await transform(overflowSource,{loader:'jsx',format:'esm'})).code).toString('base64');
const actualTranscriptPresentationURL=await actualJsxCompiler({aliases:new Map([[contextPath.href,canonicalContextURL]])})(new URL('../src/TranscriptContextPresentation.jsx',import.meta.url));
const actualNavigationLayerURL=await actualJsxCompiler()(new URL('../src/NavigationLayerTiming.jsx',import.meta.url));
const actualNavigationBaseURL=await actualJsxCompiler()(new URL('../src/NavigationBaseTiming.jsx',import.meta.url));
async function load(name,{capture=false,tail=''}={}){
 const url=new URL('../src/'+name+'.jsx',import.meta.url);let source=await readFile(url,'utf8');
 source=source.replace("from './TranscriptContextPresentation.jsx'",`from ${JSON.stringify(actualTranscriptPresentationURL)}`);
 if(name==='SceneEvidenceRenderers')source=source.replace("import {Html} from './ScenePresentationContext.jsx';",'const Html=()=>null;').replace(/^import (\w+) from ['"]([^'"]+\.jsx)['"];$/gm,(_,name)=>'const '+name+'=()=>null;');
 if(name==='SceneAnnotations')source=source.replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",`import OverflowChoice from ${JSON.stringify(actualOverflowURL)};`);
 if(name==='SceneTranscriptRenderers')source=source.replace("import {Html} from './ScenePresentationContext.jsx';",'const Html="test-html";').replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",'const OverflowChoice=()=>null;');
 if(name==='SceneMolecularRenderers')source=source.replace("import {Html,HtmlPortalContext,PresentationBudgetContext,SceneViewInformation} from './ScenePresentationContext.jsx';",`import {HtmlPortalContext,PresentationBudgetContext,SceneViewInformation} from ${JSON.stringify(canonicalContextURL)}; const Html='test-html';`).replace("import Line from './StableLine.jsx';",'const Line="test-line";').replace("import {TranscriptParts,GeneSpanMarker} from './SceneTranscriptRenderers.jsx';",'const TranscriptParts=()=>null,GeneSpanMarker=()=>null;').replace("import {EvidenceLanes} from './SceneEvidenceRenderers.jsx';",'const EvidenceLanes=()=>null;').replace("import OverflowChoice from './SceneOverflowChoice.jsx';",'const OverflowChoice=()=>null;').replace("import {useReducedMotion} from './use-reduced-motion.js';",'const useReducedMotion=()=>true;');
 source=source.replace(/from ['"]([^'"]+)['"]/g,(_,specifier)=>`from ${JSON.stringify(specifier.startsWith('data:')?specifier:specifier.startsWith('.')?new URL(specifier,url).href:pathToFileURL(require.resolve(specifier)).href)}`);
 source=source.replace(JSON.stringify(new URL('../src/NavigationLayerTiming.jsx',import.meta.url).href),JSON.stringify(actualNavigationLayerURL));
 source=source.replace(JSON.stringify(new URL('../src/NavigationBaseTiming.jsx',import.meta.url).href),JSON.stringify(actualNavigationBaseURL));
 if(capture)source+='\nfunction capture(type,props,...children){return {type,props:props||{},children:children.flat(Infinity)};}';source+=tail;
 const {code}=await transform(source,{loader:'jsx',format:'esm',...(capture?{jsxFactory:'capture'}:{})});return import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
}
const Tracks=await load('SequenceTracks',{capture:true,tail:'export function Mounted(props){globalThis.__evidenceSurfaceTree=SequenceTracks(props);return null;}'}),List=await load('FeatureList',{capture:true,tail:'export function Mounted(props){globalThis.__evidenceSurfaceTree=FeatureList(props);return null;}'}),Overflow=await load('SceneOverflowChoice',{capture:true,tail:'export function Mounted(props){globalThis.__evidenceSurfaceTree=OverflowChoice(props);return null;}'}),Evidence=await load('SceneEvidenceRenderers',{tail:'export {TrackInstancesContent};'});
const nodes=tree=>tree&&typeof tree==='object'?[tree,...(tree.children||[]).flatMap(nodes)]:[];
const annotationPresenter=await createMountedAnnotationPresenter(),Annotations={Mounted:annotationPresenter.Component};
const Molecular=await load('SceneMolecularRenderers',{capture:true,tail:'export function MountedGene(props){globalThis.__evidenceSurfaceTree=GeneStructure(props);return null;} export function MountedMolecule(props){globalThis.__evidenceSurfaceTree=Molecule(props);return null;}'}),Transcript=await load('SceneTranscriptRenderers',{capture:true,tail:'export function MountedLabel(props){globalThis.__evidenceSurfaceTree=GeneSpanMarkerContent(props);return null;}'}),TranscriptMesh=await load('SceneTranscriptRenderers');
async function fixture(run){
 const names=['window','IS_REACT_ACT_ENVIRONMENT','__evidenceSurfaceTree'],previous=Object.fromEntries(names.map(key=>[key,globalThis[key]]));globalThis.window=new EventTarget();globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:1000,height:800},root=createRoot(canvas);let scene;
 const projectionScheduler=createProjectionTestScheduler();
 const render=async(Component,props)=>{await act(async()=>root.render(React.createElement(Component,{...props,projectionScheduler})));await projectionScheduler.drain();},tree=()=>globalThis.__evidenceSurfaceTree;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:1000,height:800,top:0,left:0},camera:{position:[0,0,28]},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});await run({render,tree,get scene(){return scene;}});}finally{await act(async()=>root.unmount());for(const key of names)if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];}
}
test('actual mounted 2D and accessible record surfaces preserve inspection and forward only explicit Ctrl',()=>fixture(async f=>{
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(10)}}),feature={id:'gene',name:'Gene',start:105,end:115},track={id:'genes',kind:'genes',label:'Genes',features:[feature]},data={genome:'custom',chrom:'A',start:100,sequence:state.sequence,tracks:[track]},calls=[];
 for(const Component of [Tracks.Mounted,List.Mounted]){
  await f.render(Component,{workspaceId:'A',userId:'u',state,view:{center:120,span:40},data,peers:[],onSelect:(...args)=>calls.push(args),onHover(){},onRange(){}});
  const button=nodes(f.tree()).find(node=>node.props?.['data-gene-hit-target']==='true'||node.type==='button'&&node.children.includes('Gene'));assert.ok(button);
  for(const ctrlKey of [false,true]){await act(async()=>button.props.onClick({ctrlKey}));assert.equal(calls.at(-1)[0].id,'gene');assert.deepEqual(calls.at(-1)[1],{zoom:ctrlKey});}
 }
}));
test('actual mounted reference B base producer supplies declared reference identity rather than project A offsets',()=>fixture(async f=>{
 const state={...initialState(),genome:'hg19',chrom:'chr2',start:900,sequence:'',reference:'',browsingReference:true},data={genome:'hg19',chrom:'chr2',start:900,end:904,sequence:'ACGT',tracks:[]},calls=[];
 await f.render(Tracks.Mounted,{workspaceId:'A',state,view:{center:902,span:4},data,peers:[],readOnly:true,onSelect:(...args)=>calls.push(args),onHover(){},onRange(){}});
 const base=nodes(f.tree()).find(node=>node.type==='text'&&node.props.fontFamily==='monospace'&&node.props.onClick);assert.ok(base);await act(async()=>base.props.onClick({ctrlKey:true}));
 const [feature,options]=calls[0];assert.equal(feature.domain,'reference');assert.equal(feature.genome,'hg19');assert.equal(feature.chrom,'chr2');assert.equal(feature.anchor.start,feature.start);assert.deepEqual(options,{zoom:true});
 const working=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:0,sequence:'AAAA'}}),work={id:'A',state:working,revision:0,events:[]},frames=[];
 await createEvidenceRecordCommands({work,user:{id:'u'},historyIndex:null,documentState:working,displayState:state,workingStrand:'-',workRef:{current:work},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:0},readCommittedHistory:()=>null,readSceneCardContext:()=>({}),isCurrentInteraction:()=>true,updateView:value=>frames.push(['reference',value]),frameWorkingDNA:()=>assert.fail('B base must not frame A'),fail:message=>assert.fail(message)}).focus(feature);assert.equal(frames[0][0],'reference');assert.equal(frames[0][1].center,feature.start+.5);
}));
test('actual 3D evidence mesh emits Ctrl intent with unchanged picked world and candidates',()=>fixture(async f=>{
 const feature={id:'record',name:'Evidence',start:100,end:110},track={id:'signal',kind:'custom',features:[feature]},calls=[];
 await f.render(Evidence.TrackInstancesContent,{track,row:0,min:90,max:120,center:105,span:30,onSelect:(...args)=>calls.push(args),onHover(){}});
 let mesh;f.scene.traverse(node=>{if(node.userData?.genomicTarget==='evidence')mesh=node;});assert.ok(mesh);
 for(const ctrlKey of [false,true])await act(async()=>mesh.__r3f.handlers.onClick({ctrlKey,instanceId:0,point:new THREE.Vector3(1,2,3),object:mesh,intersections:[{object:mesh,instanceId:0}],stopPropagation(){}}));
 assert.deepEqual(calls.map(call=>call[1].zoom),[false,true]);assert.deepEqual(calls[1][1].world,[1,2,3]);assert.equal(calls[1][1].candidates[0].id,'record');
}));
test('actual overflow selection forwards one shared Ctrl focus request without legacy duplicate numeric navigation',()=>fixture(async f=>{
 const calls=[],numeric=[],record={id:'record',start:10,end:20};await f.render(Overflow.Mounted,{records:[record],label:'Records',onSelect:(...args)=>calls.push(args),onNavigate:(...args)=>numeric.push(args)});
 const select=nodes(f.tree()).find(node=>node.type==='select');await act(async()=>{select.props.onPointerDown({ctrlKey:true});select.props.onChange({target:{value:'0'}});});assert.deepEqual(calls,[[record,{zoom:true}]]);assert.deepEqual(numeric,[]);
}));
test('mounted native-select event sequence captures one-use Ctrl intent and cancellation never leaks it',()=>fixture(async f=>{
 const records=[{id:'record',start:10,end:20}],calls=[],onSelect=(...args)=>calls.push(args);await f.render(Overflow.Mounted,{records,label:'Records',onSelect});const select=nodes(f.tree()).find(node=>node.type==='select');assert.equal(select.props['aria-label'],'Inspect Records');
 const change=()=>select.props.onChange({target:{value:'0'}});
 await act(async()=>{select.props.onPointerDown({ctrlKey:true});change();change();});assert.deepEqual(calls.map(call=>call[1].zoom),[true,false]);
 for(const cancel of [()=>select.props.onBlur(),()=>select.props.onPointerCancel(),()=>select.props.onKeyDown({key:'Escape',ctrlKey:true})])await act(async()=>{select.props.onPointerDown({ctrlKey:true});cancel();change();});
 assert.deepEqual(calls.slice(2).map(call=>call[1].zoom),[false,false,false]);
 await act(async()=>{select.props.onPointerDown({ctrlKey:true});select.props.onPointerDown({ctrlKey:false});change();select.props.onKeyDown({key:'Enter',ctrlKey:true});change();});assert.deepEqual(calls.slice(-2).map(call=>call[1].zoom),[false,true]);
 for(const value of ['','-1','NaN','99','1.5','Infinity','9007199254740993']){const before=calls.length;await act(async()=>{select.props.onPointerDown({ctrlKey:true});select.props.onChange({target:{value}});});assert.equal(calls.length,before,value+' must not choose record zero');await act(async()=>change());assert.equal(calls.at(-1)[1].zoom,false,'invalid input consumed prior Ctrl intent');}
}));
test('mounted overflow source or callback-owner replacement retires an old selection interaction',()=>fixture(async f=>{
 const record={id:'same-id',start:10,end:20},records=[record],calls=[],onSelect=(...args)=>calls.push(args);await f.render(Overflow.Mounted,{records,label:'Records',onSelect});const old=nodes(f.tree()).find(node=>node.type==='select');await act(async()=>old.props.onPointerDown({ctrlKey:true}));
 await f.render(Overflow.Mounted,{records:[{...record}],label:'New source',onSelect});await act(async()=>old.props.onChange({target:{value:'0'}}));assert.deepEqual(calls,[]);
 let current=nodes(f.tree()).find(node=>node.type==='select');await act(async()=>current.props.onChange({target:{value:'0'}}));assert.equal(calls.at(-1)[1].zoom,false);
 await act(async()=>current.props.onKeyDown({key:'Enter',ctrlKey:true}));await f.render(Overflow.Mounted,{records,label:'Other owner',onSelect:(...args)=>calls.push(['new',...args])});await act(async()=>current.props.onChange({target:{value:'0'}}));assert.equal(calls.length,1);
}));
test('only committed overflow owners admit changes and unmounted controls cannot issue retained Ctrl',()=>fixture(async f=>{
 const source=await readFile(new URL('../src/SceneOverflowChoice.jsx',import.meta.url),'utf8');assert.match(source,/token=useMemo\(\(\)=>\(\{records,onSelect\}\),\[records,onSelect,disabled\]\)/);assert.match(source,/useLayoutEffect\(\(\)=>\{owner\.current=token/);assert.doesNotMatch(source,/if\(!owner\.current\|\|owner\.current\.records/);
 const records=[{id:'record',start:10,end:20}],calls=[];await f.render(Overflow.Mounted,{records,label:'Records',onSelect:(...args)=>calls.push(args)});const old=nodes(f.tree()).find(node=>node.type==='select');await act(async()=>old.props.onPointerDown({ctrlKey:true}));
 await f.render(()=>null,{});await act(async()=>{old.props.onChange({target:{value:'0'}});old.props.onPointerDown({ctrlKey:true});old.props.onChange({target:{value:'0'}});});assert.deepEqual(calls,[]);
}));

test('overflow preparation disabled state retires old Ctrl callbacks and reenable cannot revive them',()=>fixture(async f=>{
 const records=[{id:'record',start:10,end:20}],calls=[],onSelect=(...args)=>calls.push(args),props={records,label:'Prepared records',onSelect};
 await f.render(Overflow.Mounted,props);const original=nodes(f.tree()).find(node=>node.type==='select');await act(async()=>original.props.onPointerDown({ctrlKey:true}));
 await f.render(Overflow.Mounted,{...props,disabled:true});const disabled=nodes(f.tree()).find(node=>node.type==='select');assert.equal(disabled.props.disabled,true);
 await act(async()=>{original.props.onChange({target:{value:'0'}});disabled.props.onChange({target:{value:'0'}});});assert.deepEqual(calls,[]);
 await f.render(Overflow.Mounted,{...props,disabled:false});await act(async()=>original.props.onChange({target:{value:'0'}}));assert.deepEqual(calls,[],'an equal returned enabled state cannot revive the old owner');
 const current=nodes(f.tree()).find(node=>node.type==='select');await act(async()=>{current.props.onPointerDown({ctrlKey:true});current.props.onChange({target:{value:'0'}});});assert.equal(calls.length,1);assert.equal(calls[0][1].zoom,true);
}));
test('actual mounted pin sketch and label clicks preserve saved identity and frame only explicit Ctrl through canonical adapter',()=>fixture(async f=>{
 let state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(10)}});
 for(const event of [{id:'pin',type:'annotation',payload:{kind:'pin',start:3,end:3,label:'Saved pin'}},{id:'sketch',type:'annotation',payload:{kind:'locus-sketch',start:10,end:15,label:'Saved sketch',points:[[0,0],[1,1]],plane:{origin:[0,0,0],quaternion:[0,0,0,1]},style:{color:'#123456',width:2}}}])state=applyAction(state,event);
 const work={id:'A',state,revision:0,events:[]},workRef={current:work},identity={current:{userId:'u'}},generation={current:0},context={workspaceId:'A',userId:'u',historyIndex:null,generation:0,documentState:state,headState:state},committed={current:context},history={current:{historyIndex:null}},auth={current:{phase:'verified'}};
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=app.indexOf('  function readSceneCardContext(){'),end=app.indexOf('  async function focusSceneRecord(',start);assert.ok(start>=0&&end>start);
 const readContext=Function('committedSceneCardContext','sceneCardContext','authIdentity','workRef','statusIdentity','committedDraftAcceptance','loadGeneration','return ('+app.slice(start,end).trim()+');')(committed,context,auth,workRef,identity,history,generation),calls=[],selected=[];
 const commands=createEvidenceRecordCommands({work,user:{id:'u'},historyIndex:null,documentState:state,displayState:state,workingStrand:'-',workRef,statusIdentity:identity,loadGeneration:generation,readCommittedHistory:()=>history.current.historyIndex,readSceneCardContext:readContext,isCurrentInteraction:()=>true,selectFeature:feature=>{selected.push(feature);return true;},sceneSelectFeature:feature=>{selected.push(feature);return true;},frameWorkingDNA:(...args)=>calls.push(args),fail:message=>assert.fail(message)});
 const onSelect=(feature,options)=>commands.select(feature,options);await f.render(Annotations.Mounted,{state,workspaceId:'A',view:{center:120,span:40},onSelect,readSceneCardContext:readContext,Html:'test-html'});
 const geometry=[];f.scene.traverse(node=>{if(node.__r3f?.handlers.onClick&&(node.geometry?.type==='SphereGeometry'||node.isLine2))geometry.push({type:'geometry',props:node.__r3f.handlers});});assert.equal(geometry.length,2,'original pin and sketch geometry still inspect exact saved records');
 const picker=()=>annotationPresenter.nodes().find(node=>node.type==='select');assert.ok(picker(),'collapsed captions retain actual native chooser');
 const choices=['0','1'].map(value=>({type:'chooser',props:{onClick:event=>{picker().props.onKeyDown({key:'Enter',ctrlKey:event.ctrlKey});picker().props.onChange({target:{value}});}}}));
 const targets=[...geometry,...choices];assert.equal(targets.length,4,'both geometry and accessible original-record inspection paths retain ordinary/Ctrl controls');
 targets.push(...annotationPresenter.nodes().filter(node=>node.props.className==='scene-annotation-label'&&node.props.onClick));
 for(const target of targets){const before=calls.length;await act(async()=>target.props.onClick({ctrlKey:false,stopPropagation(){}}));assert.equal(calls.length,before);assert.equal(selected.at(-1).inspectionTarget.workspaceId,'A');assert.ok(['pin','sketch'].includes(selected.at(-1).inspectionTarget.annotationId));await act(async()=>target.props.onClick({ctrlKey:true,stopPropagation(){}}));assert.equal(calls.length,before+1);assert.equal(calls.at(-1)[0].strand,'-');}
 const before=calls.length,selectionCount=selected.length;workRef.current={...work,id:'B'};await act(async()=>targets[0].props.onClick({ctrlKey:true,stopPropagation(){}}));assert.equal(calls.length,before);assert.equal(selected.length,selectionCount);
}));
// Coordinated gene header's ordinary/Ctrl semantic control is mounted in
// transcript-context-presentation-mounted; these captured roots prove highlights.
test('both actual molecular saved-highlight producers forward Ctrl without changing saved targets',()=>fixture(async f=>{
 let state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(20)}});state=applyAction(state,{id:'highlight',type:'annotation',payload:{kind:'highlight',start:2,end:8,label:'Saved highlight'}});
 const gene={id:'gene',name:'Gene',start:105,end:115,strand:'-'},data={genome:'custom',chrom:'A',start:100,sequence:state.sequence,tracks:[{id:'genes',kind:'genes',features:[gene]}]},calls=[],props={state,view:{center:120,span:40,reducedMotion:true},data,workspaceId:'A',peers:[],onSelect:(...args)=>calls.push(args),onHover(){},onRange(){},selectedRange:{start:0,end:1}};
 for(const Component of [Molecular.MountedGene,Molecular.MountedMolecule]){
  await f.render(Component,props);const targets=nodes(f.tree()).filter(node=>typeof node.props?.onClick==='function'&&(node.type==='mesh'||node.type==='button'));assert.ok(targets.length);
  for(const target of targets){const previous=calls.length;let stopped=0;for(const ctrlKey of [false,true])await act(async()=>target.props.onClick({ctrlKey,stopPropagation(){stopped++;}}));assert.equal(calls.length,previous+2);assert.deepEqual(calls.slice(-2).map(call=>call[1].zoom),[false,true]);assert.equal(stopped,2);const feature=calls.at(-1)[0];if(feature.inspectionTarget){assert.deepEqual(feature.inspectionTarget,{type:'saved-annotation',workspaceId:'A',annotationId:'highlight'});assert.equal(feature.start,102);assert.equal(feature.end,108);}else assert.equal(feature.id,'gene');}
 }
}));
test('actual guide complex producer preserves guide details and source intervals with explicit Ctrl intent',()=>fixture(async f=>{
 const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(20)}}),guide={id:'guide',chrom:'A',position:110,sequence:'GTAC',strand:'+'};state.analyses=[{manifest:{id:'guide-run',scope:'sequence',module:'crispr'},result:{selected:[guide]}}];const calls=[];
 await f.render(Molecular.MountedMolecule,{state,view:{center:120,span:40,reducedMotion:true},data:{genome:'custom',chrom:'A',start:100,sequence:state.sequence,tracks:[]},workspaceId:'A',peers:[],onSelect:(...args)=>calls.push(args),onHover(){},onRange(){},selectedRange:{start:0,end:1}});
 const target=nodes(f.tree()).find(node=>node.type==='group'&&node.props.onClick);assert.ok(target);
 for(const ctrlKey of [false,true])await act(async()=>target.props.onClick({ctrlKey,stopPropagation(){}}));assert.deepEqual(calls.map(call=>call[1].zoom),[false,true]);assert.equal(calls[0][0].details,guide);assert.deepEqual([calls[0][0].start,calls[0][0].end],[110,114]);
}));
test('actual transcript label and instanced part mesh forward Ctrl and preserve the picked world anchor',()=>fixture(async f=>{
 const gene={id:'gene',name:'Gene',start:105,end:115,strand:'-'},calls=[],props={gene,index:0,min:100,max:140,center:120,span:40,onSelect:(...args)=>calls.push(args),onHover(){}};
 await f.render(Transcript.MountedLabel,props);const label=nodes(f.tree()).find(node=>node.type==='button');assert.ok(label);for(const ctrlKey of [false,true])await act(async()=>label.props.onClick({ctrlKey,stopPropagation(){}}));assert.deepEqual(calls.map(call=>call[1].zoom),[false,true]);assert.equal(calls[0][0].id,'gene');
 calls.length=0;const part={id:'part',name:'Exon',start:105,end:110};await f.render(TranscriptMesh.TranscriptInstances,{parts:[part],min:100,max:140,center:120,span:40,appearance:'coding',color:'#123456',onSelect:(...args)=>calls.push(args),onHover(){}});let mesh;f.scene.traverse(node=>{if(node.isInstancedMesh)mesh=node;});assert.ok(mesh);
 for(const ctrlKey of [false,true])await act(async()=>mesh.__r3f.handlers.onClick({ctrlKey,instanceId:0,point:new THREE.Vector3(1,2,3),stopPropagation(){}}));assert.deepEqual(calls.map(call=>call[1].zoom),[false,true]);assert.equal(calls[1][0],part);assert.deepEqual(calls[1][1].world,[1,2,3]);
}));

test('actual Mac2D list overflow evidence and transcript surfaces reserve Control-secondary and preserve Command framing source',async()=>{
 const original=Object.getOwnPropertyDescriptor(globalThis,'navigator');Object.defineProperty(globalThis,'navigator',{configurable:true,value:{platform:'MacIntel'}});try{await fixture(async f=>{const state=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'A',start:100,sequence:'ACGT'.repeat(10)}}),feature={id:'gene',name:'Gene',start:105,end:115},track={id:'genes',kind:'genes',features:[feature]},data={genome:'custom',chrom:'A',start:100,sequence:state.sequence,tracks:[track]},calls=[],onSelect=(...args)=>calls.push(args),check=async click=>{let stopped=0;const before=calls.length;await act(async()=>click({button:0,ctrlKey:true,stopPropagation(){stopped++;}}));assert.equal(calls.length,before);assert.equal(stopped,0,'Secondary stays with existing context owner');await act(async()=>click({button:0,metaKey:true,stopPropagation(){stopped++;}}));assert.equal(calls.length,before+1);assert.equal(calls.at(-1)[1].zoom,true);};
 for(const Component of [Tracks.Mounted,List.Mounted]){await f.render(Component,{workspaceId:'A',userId:'u',state,view:{center:120,span:40},data,peers:[],onSelect,onHover(){},onRange(){}});const target=nodes(f.tree()).find(node=>node.props?.['data-gene-hit-target']==='true'||node.type==='button'&&node.children.includes('Gene'));assert.ok(target);await check(target.props.onClick);assert.equal(calls.at(-1)[0].id,'gene');}
 await f.render(Overflow.Mounted,{records:[feature],label:'Mac records',onSelect});const select=nodes(f.tree()).find(node=>node.type==='select'),before=calls.length;await act(async()=>{select.props.onPointerDown({button:0,ctrlKey:true});select.props.onChange({target:{value:'0'}});});assert.equal(calls.length,before);await act(async()=>{select.props.onPointerDown({button:0,metaKey:true});select.props.onChange({target:{value:'0'}});});assert.equal(calls.length,before+1);assert.equal(calls.at(-1)[1].zoom,true);
 await f.render(Evidence.TrackInstancesContent,{track,row:0,min:90,max:120,center:105,span:30,onSelect,onHover(){}});let mesh;f.scene.traverse(node=>{if(node.userData?.genomicTarget==='evidence')mesh=node;});await check(event=>mesh.__r3f.handlers.onClick({...event,instanceId:0,point:new THREE.Vector3(1,2,3),object:mesh,intersections:[{object:mesh,instanceId:0}]}));assert.deepEqual(calls.at(-1)[1].world,[1,2,3]);
 await f.render(Transcript.MountedLabel,{gene:feature,index:0,min:100,max:140,center:120,span:40,onSelect,onHover(){}});await check(nodes(f.tree()).find(node=>node.type==='button').props.onClick);
 });}finally{if(original)Object.defineProperty(globalThis,'navigator',original);else delete globalThis.navigator;}
});
