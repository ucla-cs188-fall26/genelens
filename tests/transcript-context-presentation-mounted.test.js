import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act,createContext,useContext,useLayoutEffect,useRef,useState} from 'react';
import {createRoot,extend,useThree} from '@react-three/fiber';
import {transform} from 'esbuild';
import * as THREE from 'three';
import {transcriptDisplaySegments,transcriptSourceIdentity} from '../shared/transcript-display.js';
import {transcriptContextParts} from '../shared/transcript-context.js';
import {useTranscriptContextReport} from '../src/use-transcript-context-report.js';
import {sceneScheduler} from './helpers/staged-scene-fixture.js';

const require=createRequire(import.meta.url);extend(THREE);
let fixtureSerial=0;
const content=value=>Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):value==null?'':String(value);
const genes=['A','B'].map((suffix,index)=>({id:`record-${suffix}`,name:'SIMULATED shared gene',start:100,end:614,strand:'-',transcriptSource:{track:`track-${suffix}`,source:'SIMULATED',sourceVersion:`version-${index+1}`},details:{transcriptModel:{id:`TX-${suffix}`,status:'noncoding',strand:'-',exons:Array.from({length:129},(_,i)=>({start:100+i*4,end:102+i*4}))}}}));

test('actual Inspector consumes complete prepared parts without invoking the legacy model parser',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const model=genes[1],parts=transcriptContextParts(model),descriptor=Object.getOwnPropertyDescriptor(model.details.transcriptModel,'exons');let live=true;
 const preparation={token:{},status:'ready',models:genes,displayed:[],counts:{parts:258},isCurrent:()=>live,currentModel:record=>record===model||record?.sourceRecordKey===transcriptSourceIdentity(model)?model:null,currentPart:record=>live?parts.find(part=>part.id===record?.id)??null:null,fullPartsFor:()=>({status:'ready',model,parts}),sectionFor:()=>({status:'ready',parts:[],geometryParts:[]})};
 const f=await fixture();try{Object.defineProperty(model.details.transcriptModel,'exons',{configurable:true,get(){throw Error('Prepared Inspector must not parse original exons again');}});await f.render({displayed:[],preparation,inspected:model});const nodes=f.nodes(),chooser=nodes.find(node=>node.tag==='select'&&String(node.props['aria-label']).includes('original parts of'));assert.ok(chooser);assert.ok(nodes.some(node=>node.tag==='summary'&&node.text==='Original transcript parts (129)'));await act(async()=>chooser.props.onChange({target:{value:'128'}}));assert.equal(f.selected,parts[128]);live=false;const selected=f.selected;await act(async()=>chooser.props.onChange({target:{value:'0'}}));assert.equal(f.selected,selected);}
 finally{Object.defineProperty(model.details.transcriptModel,'exons',descriptor);await f.close();if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});

// Real component hooks, chooser and THREE geometry. Only Html/native DOM are
// controlled hosts with declared intrinsic dimensions. Native browser overlap,
// contrast, GPU, event trust and performance are NOT established by this test.
async function fixture({width=1440,height=870,scheduler:providedScheduler}={}){
 const scheduler=providedScheduler||sceneScheduler();
 const hosts=new Set(),Anchor=createContext(null),key='__transcriptMountedFixture'+(++fixtureSerial),previous=globalThis[key],compiled=new Map();
 function Html({children,position=[0,0,0]}){const anchor=useRef();return React.createElement('group',{ref:anchor,position},React.createElement(Anchor.Provider,{value:anchor},children));}
 const Host=React.forwardRef(function Host({tag,...props},ref){const anchor=useContext(Anchor),{camera,size}=useThree(),holder=useRef(null);if(!holder.current)holder.current={offsetWidth:420,offsetHeight:240,style:{},attributes:new Map(),getAttribute(name){return this.attributes.get(name)??null;},setAttribute(name,value){this.attributes.set(name,value);},removeAttribute(name){this.attributes.delete(name);}};const node=holder.current;Object.assign(node,{tag,tagName:tag.toUpperCase(),props,anchor,camera,size});useLayoutEffect(()=>{hosts.add(node);return()=>hosts.delete(node);},[]);useLayoutEffect(()=>{if(typeof ref==='function'){const cleanup=ref(node);return()=>{if(typeof cleanup==='function')cleanup();else ref(null);};}if(ref)ref.current=node;return()=>{if(ref)ref.current=null;};},[ref]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));});
 const dom=new Set(['button','label','select','option','span','details','summary','p','div','strong','small','section','aside']);
 const native=(type,props,...children)=>dom.has(type)?React.createElement(Host,{...props,tag:type},...children):React.createElement(type,props,...children);
 globalThis[key]={Html,native};
 async function compile(url){if(compiled.has(url.href))return compiled.get(url.href);const promise=(async()=>{let source=await readFile(url,'utf8');source=source.replace("import {Html} from './ScenePresentationContext.jsx';",`const Html=globalThis[${JSON.stringify(key)}].Html;`);for(const [whole,binding,,specifier]of [...source.matchAll(/^import (.+?) from (['"])([^'"]+)\2;/gm)]){const target=specifier.startsWith('.')?new URL(specifier,url):null,href=target?.pathname.endsWith('.jsx')?await compile(target):target?.href??pathToFileURL(require.resolve(specifier)).href;source=source.replace(whole,`import ${binding} from ${JSON.stringify(href)};`);}source+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'})).code).toString('base64');})();compiled.set(url.href,promise);return promise;}
 let root,scene,fiber,report,selected=null,commits=0,lastProps={},closed=false;
 try{const module=await import(await compile(new URL('../src/SceneTranscriptRenderers.jsx',import.meta.url))),Presentation=(await import(await compile(new URL('../src/TranscriptContextPresentation.jsx',import.meta.url)))).default,Fallback=(await import(await compile(new URL('../src/TranscriptContextFallback.jsx',import.meta.url)))).default,Inspection=(await import(await compile(new URL('../src/TranscriptPartInspection.jsx',import.meta.url)))).default,canvas={width,height};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,21],fov:36},size:{width,height,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;fiber=state;}});
  function Parent({scope='actor/workspace/live',models=genes,displayed=models,onSelect=()=>{},canInspect=()=>true,geneView=false,preparation,inspected}){const channel=useTranscriptContextReport([scope,models]),[record,setRecord]=useState(null);report=channel.report;selected=record;useLayoutEffect(()=>{commits++;});const choose=(part,options)=>{onSelect(part,options);setRecord(part);};return React.createElement(React.Fragment,null,...displayed.map((gene,index)=>React.createElement(module.GeneSpanMarker,{key:transcriptSourceIdentity(gene),gene,index,min:100,max:900,center:500,span:800,onSelect:choose,onHover(){},showControls:false})),React.createElement(Presentation,{preparation,models,displayed,min:100,max:900,strand:'-',scope,canInspect,geneView,onSelect:choose,channel:channel.channel,...(scheduler?{scheduler,workQuantum:1}:{})}),React.createElement(Fallback,{preparation,report:channel.report,models,scope,canInspect,onSelect:choose}),(record||inspected)&&React.createElement(Inspection,{preparation,selected:record||inspected,models,scope,canInspect,onSelect:choose}));}
  const render=async(props={})=>{lastProps={...lastProps,...props};await act(async()=>root.render(React.createElement(Parent,lastProps)));if(!providedScheduler)await scheduler.drain();};
  return {render,get scene(){return scene;},get report(){return report;},get selected(){return selected;},get commits(){return commits;},frame:()=>act(async()=>{for(const subscriber of fiber.internal.subscribers)subscriber.ref.current(fiber,1/60);}),nodes:()=>[...hosts].map(node=>({...node,text:content(node.props.children)})),close:async()=>{if(closed)return;closed=true;await act(async()=>root.unmount());if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;}};
 }catch(error){if(root)await act(async()=>root.unmount());if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;throw error;}
}

test('actual two-model context preserves geometry and all parts without overlapping independent controls',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const before=structuredClone(genes),f=await fixture();
 try{await f.render();const meshes=[];f.scene.traverse(node=>{if(node.isInstancedMesh)meshes.push(node);});assert.equal(meshes.reduce((total,mesh)=>total+mesh.count,0),256);
  const nodes=f.nodes(),headers=nodes.filter(node=>node.tag==='button'&&/SIMULATED shared gene.*TX-[AB]/.test(node.text)),parts=nodes.filter(node=>node.tag==='label'&&/parts of SIMULATED shared gene.*\(129\)/.test(node.text));assert.equal(headers.length,2);assert.equal(parts.length,2);for(const suffix of ['A','B'])assert.ok(headers.some(node=>node.text.includes(`TX-${suffix}`)));assert.deepEqual(genes,before);
  // The original dec4ca3 world-space overlap counterexample is retained. The
  // successor composes the actual new parent presentation: one bounded panel,
  // normal-flow sections, no independent absolutely positioned name/selects.
  // Browser rectangles, scrolling and visibility remain native proof duties.
  assert.equal(nodes.filter(node=>node.props.className==='scene-transcript-context').length,1);assert.equal(nodes.filter(node=>node.tag==='section'&&node.props['data-transcript-model']).length,2);
  for(const node of [...headers,...parts])assert.notEqual(node.props.style?.position,'absolute');for(const node of headers)assert.equal(node.props.style.whiteSpace,'normal');assert.equal(nodes.some(node=>node.tag==='label'&&/129 transcript parts/.test(node.text)),false);
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

for(const width of [390,760,1440])test(`actual ${width}px transcript controls keep compact choice and expandable source facts without changing inspection`,async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const calls=[],f=await fixture({width,height:width===390?844:1000});
 try{
  await f.render({onSelect:(record,options)=>calls.push({record,options})});const nodes=f.nodes(),help=nodes.find(node=>node.tag==='details'&&node.props['aria-label']==='Transcript source and display details');assert.ok(help);assert.notEqual(help.props.open,true);assert.match(help.text,/2 transcript annotations overlap the current locus; 2 are selected for 3D/);assert.match(help.text,/256 of 258 intersecting parts selected as 3D boxes/);assert.match(help.text,/not recalculated from DNA edits/);assert.match(help.text,/does not mean source parts are absent/);assert.match(help.text,/Ctrl-click.*Focus/);
  const panel=nodes.find(node=>node.props.className==='scene-transcript-context'),fallback=nodes.find(node=>node.props.className==='transcript-context-fallback');assert.ok(panel||fallback);assert.ok(nodes.some(node=>node.tag==='p'&&node.text==='Inspect without moving the camera.'));if(panel){assert.ok(panel.props.style.width<=width);assert.equal(panel.props.style.maxHeight,240);assert.equal(panel.props.style.overflow,'auto');assert.equal(panel.props.style.overscrollBehavior,'contain');}else assert.match(help.text,/outside the 3D viewport/);
  const chooser=nodes.find(node=>node.tag==='select'&&/^Inspect (current )?transcript models \(2\)$/.test(node.props['aria-label']));assert.ok(chooser);assert.equal(chooser.props.disabled,false);await act(async()=>{chooser.props.onKeyDown({key:'End',ctrlKey:false,metaKey:true});chooser.props.onChange({target:{value:'1'}});});assert.equal(calls.length,1);assert.equal(calls[0].record,genes[1]);assert.deepEqual(calls[0].options,{zoom:false});
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('actual transcript chooser retains second-page 29 parts and original source on ordinary and Ctrl inspection',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const selected=[],f=await fixture();
 try{await f.render({onSelect:(record,options)=>selected.push({record,options})});const expected=transcriptDisplaySegments(genes[0]);assert.equal(expected.length,129);let nodes=f.nodes(),next=nodes.filter(node=>node.props['aria-label']==='Next overflow records')[0];assert.ok(next);await act(async()=>{next.props.onClick();});nodes=f.nodes();const options=nodes.filter(node=>node.tag==='option'&&node.props.value!==''&&Number(node.props.value)>=100);assert.equal(options.length,29);assert.equal(options.at(-1).props.value,128);
  for(const ctrlKey of [false,true]){const select=f.nodes().find(node=>node.tag==='select'&&node.props['aria-label'].startsWith('Inspect parts of ')&&node.props['aria-label'].includes('TX-A'));await act(async()=>{select.props.onKeyDown({key:'End',ctrlKey});select.props.onChange({target:{value:'128'}});});}assert.equal(selected.length,2);for(const item of selected){assert.equal(item.record.id,expected[128].id);assert.equal(item.record.sourceRecordKey,transcriptSourceIdentity(genes[0]));assert.deepEqual([item.record.start,item.record.end],[expected[128].start,expected[128].end]);assert.equal(item.record.strand,'-');assert.deepEqual(item.record.transcriptSource,genes[0].transcriptSource);}assert.deepEqual(selected.map(item=>item.options),[{zoom:false},{zoom:true}]);
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('actual external coordinator reports all canonical models while retaining only the chosen geometry subset',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const f=await fixture({width:900,height:200}),models=Array.from({length:8},(_,i)=>({...genes[0],id:`original-${i}`,details:{...genes[0].details,transcriptModel:{...genes[0].details.transcriptModel,id:`TX-${i}`}}}));
 try{await f.render({models,displayed:models.slice(0,2)});assert.ok(f.report,'Declared crowded host must publish the actual external report to its parent');assert.deepEqual([f.report.models,f.report.displayedModels,f.report.parts,f.report.geometryParts],[8,2,1032,256]);const nodes=f.nodes();assert.equal(nodes.filter(node=>node.props.className==='scene-transcript-context').length,0);assert.equal(nodes.filter(node=>node.props.className==='transcript-context-fallback').length,1);assert.equal(f.selected,null,'layout/report alone does not select or open a model');const meshes=[];f.scene.traverse(node=>{if(node.isInstancedMesh)meshes.push(node);});assert.equal(meshes.reduce((n,mesh)=>n+mesh.count,0),256);await f.render({models:[],displayed:[]});assert.equal(f.report,null,'empty source cannot leave a zero-model fallback');assert.equal(f.nodes().some(node=>node.props.className==='transcript-context-fallback'),false);
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('actual conventional model entry deliberately opens the inspector parts and retains current part membership',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const calls=[],f=await fixture({width:900,height:200});
 try{await f.render({onSelect:(...args)=>calls.push(args)});assert.ok(f.report);assert.equal(f.selected,null);let select=f.nodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Inspect current transcript models (2)');assert.ok(select);await act(async()=>{select.props.onKeyDown({key:'End',ctrlKey:false});select.props.onChange({target:{value:'1'}});});assert.equal(f.selected,genes[1]);assert.deepEqual(calls[0],[genes[1],{zoom:false}]);assert.ok(f.nodes().some(node=>node.props.className==='transcript-part-inspection'));const next=f.nodes().find(node=>node.props['aria-label']==='Next overflow records');await act(async()=>next.props.onClick());const lastPage=f.nodes().filter(node=>node.tag==='option'&&node.props.value!==''&&Number(node.props.value)>=100);assert.equal(lastPage.length,29);assert.equal(lastPage.at(-1).props.value,128);select=f.nodes().find(node=>node.tag==='select'&&node.props['aria-label'].startsWith('Inspect original parts of '));await act(async()=>{select.props.onKeyDown({key:'End',ctrlKey:false});select.props.onChange({target:{value:'128'}});});assert.equal(f.selected.sourceRecordKey,transcriptSourceIdentity(genes[1]));assert.equal(f.selected.id,transcriptDisplaySegments(genes[1])[128].id);assert.deepEqual([f.selected.start,f.selected.end],[612,614]);assert.equal(calls.length,2);assert.deepEqual(calls[1][1],{zoom:false});
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('unchanged actual coordinator frames and parent updates do not create report commit loops',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const f=await fixture({width:900,height:200});
 try{await f.render();await f.frame();const before=f.commits,report=f.report;for(let i=0;i<8;i++)await f.frame();assert.equal(f.commits,before);assert.equal(f.report,report);await f.render({scope:'other-owner'});const current=f.report;await f.render({scope:'actor/workspace/live'});assert.ok(f.report);assert.notEqual(f.report,current,'returning equal scope gets a fresh committed owner');
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('actual coordinated gene-structure header retains source, semantic description and ordinary versus Ctrl intent',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const calls=[],f=await fixture();
 try{await f.render({geneView:true,onSelect:(...args)=>calls.push(args)});for(const ctrlKey of [false,true]){const header=f.nodes().find(node=>node.tag==='button'&&/SIMULATED shared gene.*TX-A/.test(node.text));assert.ok(header);let stopped=0;await act(async()=>header.props.onClick({ctrlKey,stopPropagation(){stopped++;}}));assert.equal(stopped,1);}assert.equal(calls.length,2);assert.deepEqual(calls.map(call=>call[1]),[{zoom:false},{zoom:true}]);for(const [record]of calls){assert.equal(record.id,genes[0].id);assert.equal(record.kind,'Gene structure');assert.match(record.description,/^Transcript .*Thick CDS and thin UTR parts use declared coding bounds/);assert.deepEqual(record.transcriptSource,genes[0].transcriptSource);assert.deepEqual([record.start,record.end],[genes[0].start,genes[0].end]);}
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('same-owner actual Inspector part chooser retains begun Ctrl through a parent rerender and uses current delivery',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const initial=[],current=[],f=await fixture({width:900,height:200});
 try{await f.render({onSelect:(...args)=>initial.push(args)});const model=f.nodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Inspect current transcript models (2)');await act(async()=>model.props.onChange({target:{value:'1'}}));assert.equal(initial.length,1);const find=()=>f.nodes().find(node=>node.tag==='select'&&node.props['aria-label'].startsWith('Inspect original parts of ')&&node.props['aria-label'].includes('TX-B')),before=find();assert.ok(before);await act(async()=>before.props.onPointerDown({ctrlKey:true}));await f.render({onSelect:(...args)=>current.push(args)});const after=find();assert.equal(after.attributes,before.attributes,'same actual controlled native host, not a remounted control');await act(async()=>after.props.onChange({target:{value:'128'}}));assert.equal(initial.length,1,'retired delivery callback is not used');assert.equal(current.length,1);assert.equal(current[0][0].id,transcriptDisplaySegments(genes[1])[128].id);assert.equal(current[0][0].sourceRecordKey,transcriptSourceIdentity(genes[1]));assert.deepEqual(current[0][1],{zoom:true},'same biological/presentation owner must not lose its initiating Ctrl intent merely because parent delivery rerendered');
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('actual part chooser rejects retired source, owner ABA and unmounted interaction callbacks',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const calls=[],f=await fixture(),select=()=>f.nodes().find(node=>node.tag==='select'&&node.props['aria-label'].startsWith('Inspect parts of ')&&node.props['aria-label'].includes('TX-A'));
 try{await f.render({onSelect:(...args)=>calls.push(args)});const original=select();await act(async()=>original.props.onPointerDown({ctrlKey:true}));await f.render({scope:'other-owner'});await act(async()=>original.props.onChange({target:{value:'128'}}));assert.deepEqual(calls,[]);await f.render({scope:'actor/workspace/live'});await act(async()=>original.props.onChange({target:{value:'128'}}));assert.deepEqual(calls,[],'equal scope returning does not revive an old callback');const returned=select();await act(async()=>returned.props.onPointerDown({ctrlKey:true}));const replacement=genes.map(gene=>({...gene,transcriptSource:{...gene.transcriptSource,sourceVersion:'replacement-source'}}));await f.render({models:replacement});await act(async()=>returned.props.onChange({target:{value:'128'}}));assert.deepEqual(calls,[]);const latest=select();await act(async()=>latest.props.onPointerDown({ctrlKey:true}));await f.close();await act(async()=>latest.props.onChange({target:{value:'128'}}));assert.deepEqual(calls,[]);
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

for(const external of [false,true])test(`actual staged transcript leaf retains selected readiness and honest ${external?'external':'scene'} pending counts`,async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const scheduler=sceneScheduler(),f=await fixture({width:external?900:1440,height:external?200:870,scheduler}),displayed=[genes[0]];
 try{
  await f.render({displayed});const labels=()=>f.nodes().filter(node=>node.tag==='label'&&/^parts of /.test(node.text));
  const detail=f.nodes().find(node=>node.tag==='details'&&node.props['aria-label']==='Transcript source and display details');assert.ok(detail);assert.notEqual(detail.props.open,true);assert.match(detail.text,/Full transcript part counts: pending/);assert.match(detail.text,/Missing counts do not establish absent annotation/);assert.doesNotMatch(detail.text,/0 of 0|shown in 3D/);
  assert.equal(labels().length,0,'unprepared parts must not synchronously mount interactive option rows');
  assert.match(f.nodes().map(node=>node.text).join('\n'),/Transcript parts: pending|Full transcript part counts: pending/);
  if(external){assert.equal(f.report.state,'pending');assert.equal(f.report.parts,null);const chooser=f.nodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Inspect current transcript models (2)');assert.ok(chooser);await act(async()=>chooser.props.onChange({target:{value:'0'}}));assert.equal(f.selected,null,'pending model proof cannot fall back to unprepared legacy authority');}
  let independent=false;
  for(let i=0;i<100000&&scheduler.size;i++){await act(async()=>scheduler.step());const partsReady=external?!!f.report?.preparation?.sections[0]?.parts.length:labels().length===1;if(partsReady&&(!external||f.report.parts===null)){independent=true;break;}}
  assert.ok(independent,'selected parts become ready while unrelated total work is unfinished');await scheduler.drain();
  if(external){assert.equal(f.report.parts,258);assert.equal(f.report.geometryParts,128);assert.equal(f.report.preparation.sections[0].parts.length,129);}else assert.match(labels()[0].text,/\(129\)/);
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});
