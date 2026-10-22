import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {createMountedNativeHost} from './helpers/mounted-native-host.js';

extend(THREE);const require=createRequire(import.meta.url);let serial=0;
// Actual scene component/hooks/THREE geometry and actual JSX children. Only
// native HTML output/portal positioning is adapted; no GPU or focus claim.
test('51 eligible saved pins disclose exact scene cap and permit ordinary inspection of the omitted original record',async()=>{
 const previous={act:globalThis.IS_REACT_ACT_ENVIRONMENT,native:globalThis.__denseAnnotationNative};const host=createMountedNativeHost();let root;
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.__denseAnnotationNative=(type,props,...children)=>typeof type==='string'&&!['group','mesh','sphereGeometry','meshBasicMaterial','primitive'].includes(type)?host.create(type,props,...children):React.createElement(type,props,...children);
  const compiled=new Map();
  async function compile(url){
   if(compiled.has(url.href))return compiled.get(url.href);
   const pending=(async()=>{
    let source=await readFile(url,'utf8');const imports=[...source.matchAll(/^import (.+?) from (['"])([^'"]+)\2;/gm)];
    for(const [whole,binding,quote,name] of imports){const target=name.startsWith('.')?new URL(name,url):null,href=target?.pathname.endsWith('.jsx')?await compile(target):target?.href??pathToFileURL(require.resolve(name)).href;source=source.replace(whole,`import ${binding} from ${JSON.stringify(href)};`);}
    source+='\nconst native=globalThis.__denseAnnotationNative;';
    const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#dense-'+(++serial);
   })();compiled.set(url.href,pending);return pending;
  }
  const {SceneAnnotations}=await import(await compile(new URL('../src/SceneAnnotations.jsx',import.meta.url)));
  let state=applyAction(initialState(),{id:'load-dense',type:'load',payload:{genome:'custom',chrom:'dense-pins',start:100,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}});
  const annotate=(id,start,extra={})=>{state=applyAction(state,{id,type:'annotation',payload:{kind:'pin',boundary:start,label:id,...extra}});};
  for(let index=1;index<=51;index++)annotate('pin-'+index,index);
  annotate('hidden-pin',5);state=applyAction(state,{id:'hide',type:'updateAnnotation',payload:{id:'hidden-pin',hidden:true}});
  annotate('resolved-pin',6);state=applyAction(state,{id:'resolve',type:'updateAnnotation',payload:{id:'resolved-pin',status:'resolved'}});
  annotate('offscreen-pin',100);annotate('separate-highlight',4,{kind:'highlight',start:4,end:6});
  const before=structuredClone(state),selected=[],workspaceId='dense-work',view={...state.view,center:130,span:60};
  const Html=({children,...props})=>host.create('div',props,children),canvas={width:900,height:700};let scene;
  root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:900,height:700,top:0,left:0},camera:{position:[0,0,30],fov:45},frameloop:'never',dpr:1,onCreated:value=>{scene=value.scene;}});
  await act(async()=>root.render(React.createElement(SceneAnnotations,{state,view,Html,workspaceId,onSelect:(...args)=>selected.push(args),readOnly:false})));
  const nodes=()=>host.snapshot().children,labelButtons=()=>nodes().filter(node=>node.type==='button'&&node.props.className==='scene-annotation-label');
  assert.ok(labelButtons().length<=24,'Caption budget is separate from original50marker maximum; this host does not supply native dimensions');
  const spheres=[];scene.traverse(node=>{if(node.geometry?.type==='SphereGeometry')spheres.push(node);});assert.equal(spheres.length,50);
  assert.deepEqual(state,before);assert.deepEqual(selected,[]);
  const summary=nodes().filter(node=>node.type==='summary'&&node.children.join('')===`51 locus annotations in view · 50 markers · ${labelButtons().length} labels · ${51-labelButtons().length} labels collapsed`);assert.equal(summary.length,1,'Dense labels need separate actual marker/caption/collapsed counts');
  const picker=nodes().filter(node=>node.type==='select'&&node.props['aria-label']==='Inspect all locus annotations (51)');assert.equal(picker.length,1,'All retained eligible records need an accessible inspection path');
  const currentPickerProps=(count=51)=>nodes().find(node=>node.type==='select'&&node.props['aria-label']===`Inspect all locus annotations (${count})`).props;
  const options=nodes().filter(node=>node.type==='option'&&node.props.value!=='');assert.equal(options.length,51);assert.ok(options.some(node=>node.props.value===50&&node.children.join('').includes('pin-51')));assert.ok(options.every(node=>!node.children.join('').match(/hidden-pin|resolved-pin|offscreen-pin|separate-highlight/)));
  assert.equal(options.find(node=>node.props.value===50).children.join(''),'pin-51 · Boundary 151','Boundary 151 is not a base152 interval and source origin is added exactly once');assert.ok(options.every(node=>!node.children.join('').match(/NaN|undefined/)));
  await act(async()=>{picker[0].props.onChange({target:{value:'50'}});});
  assert.equal(selected.length,1);assert.equal(selected[0][0].id,'pin-51');assert.equal(selected[0][0].name,'pin-51');assert.deepEqual(selected[0][0].inspectionTarget,{type:'saved-annotation',workspaceId,annotationId:'pin-51'});assert.equal(selected[0][0].start,151);assert.equal(selected[0][0].end,151);assert.equal(selected[0][1].zoom,false,'Ordinary inspection must not automatically frame or zoom');
  assert.ok(labelButtons().length<=24);assert.deepEqual(state,before,'Inspection does not write DNA, annotations, layout or source metadata');
  // Modifier intent remains explicit and is consumed once; ordinary choices
  // cannot reuse a previous Ctrl choice to silently navigate.
  await act(async()=>{const props=currentPickerProps();props.onKeyDown({key:'Enter',ctrlKey:true});props.onChange({target:{value:'50'}});});assert.equal(selected.length,2);assert.equal(selected[1][1].zoom,true);
  await act(async()=>{currentPickerProps().onChange({target:{value:'49'}});});assert.equal(selected.length,3);assert.equal(selected[2][1].zoom,false);
  const renderCurrent=async()=>act(async()=>root.render(React.createElement(SceneAnnotations,{state,view,Html,workspaceId,onSelect:(...args)=>selected.push(args),readOnly:false})));
  state=applyAction(state,{id:'remove-first',type:'removeAnnotation',payload:{id:'pin-1'}});await renderCurrent();
  assert.ok(labelButtons().length<=24);assert.ok(nodes().some(node=>node.type==='option'&&node.children.join('')==='pin-51 · Boundary 151'));assert.equal(nodes().filter(node=>node.type==='summary'&&node.children.join('').includes('50 locus annotations in view · 50 markers')).length,1);assert.equal(nodes().filter(node=>node.type==='select').length,1,'Below51still exposes every collapsed original caption');
  // A retained callback from the retired record list cannot select after its
  // density record list is retired, even though the annotation is retained.
  await act(async()=>{picker[0].props.onChange({target:{value:'50'}});});assert.equal(selected.length,3);
  state=applyAction(state,{id:'hide-second',type:'updateAnnotation',payload:{id:'pin-2',hidden:true}});await renderCurrent();assert.ok(labelButtons().length<=24);
  annotate('pin-52',52);annotate('pin-53',53);await renderCurrent();
  assert.ok(labelButtons().length<=24);assert.equal(nodes().filter(node=>node.type==='summary'&&node.children.join('')===`51 locus annotations in view · 50 markers · ${labelButtons().length} labels · ${51-labelButtons().length} labels collapsed`).length,1);
  const currentPicker=nodes().find(node=>node.type==='select'&&node.props['aria-label']==='Inspect all locus annotations (51)');assert.ok(currentPicker);
  const currentOptions=nodes().filter(node=>node.type==='option'&&node.props.value!=='');assert.equal(currentOptions.length,51);assert.ok(currentOptions.every(node=>!node.children.join('').match(/^pin-1 ·|^pin-2 ·|hidden-pin|resolved-pin|offscreen-pin|separate-highlight/)));
  const currentState=structuredClone(state);await act(async()=>{currentPicker.props.onChange({target:{value:'50'}});});assert.equal(selected.length,4);assert.equal(selected[3][0].id,'pin-53');assert.equal(selected[3][0].start,153);assert.equal(selected[3][1].zoom,false);assert.deepEqual(state,currentState);
  annotate('text-record',10,{kind:'text',start:10,end:12});annotate('sketch-record',20,{kind:'locus-sketch',start:20,end:24,points:[[0,0],[1,1]],plane:{origin:[0,0,0],quaternion:[0,0,0,1]}});
  annotate('legacy-boundary',54);state={...state,annotations:state.annotations.map(annotation=>{if(annotation.id!=='legacy-boundary')return annotation;const {start,end,...rest}=annotation;return {...rest,boundary:54};})};await renderCurrent();
  const typedOptions=nodes().filter(node=>node.type==='option'&&node.props.value!=='');assert.equal(typedOptions.length,54);assert.equal(typedOptions[51].children.join(''),'text-record · 111–112');assert.equal(typedOptions[52].children.join(''),'sketch-record · 121–124');assert.equal(typedOptions[53].children.join(''),'legacy-boundary · Boundary 154');assert.ok(typedOptions.every(node=>!node.children.join('').match(/NaN|undefined/)));
  const typedPicker=nodes().find(node=>node.type==='select'&&node.props['aria-label']==='Inspect all locus annotations (54)'),typedState=structuredClone(state);assert.ok(typedPicker);
  for(const [value,id,start,end] of [['51','text-record',110,112],['52','sketch-record',120,124],['53','legacy-boundary',154,154]]){await act(async()=>{currentPickerProps(54).onChange({target:{value}});});const [record,options]=selected.at(-1);assert.equal(record.id,id);assert.equal(record.inspectionTarget.annotationId,id);assert.equal(record.start,start);assert.equal(record.end,end);assert.equal(options.zoom,false);}
  assert.deepEqual(state,typedState);assert.ok(labelButtons().length<=24);
 }finally{if(root)await act(async()=>root.unmount());if(previous.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous.act;if(previous.native===undefined)delete globalThis.__denseAnnotationNative;else globalThis.__denseAnnotationNative=previous.native;}
});
