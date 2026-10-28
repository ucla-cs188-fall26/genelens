import {SceneAnnotationTimingProvider,SceneAnnotationTimingContext} from '../src/scene-annotation-timing-context.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,forwardRef,useLayoutEffect,useRef,useState} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {presentationBudgets} from '../shared/adaptive-presentation.js';

extend(THREE);const require=createRequire(import.meta.url);let serial=0;
// Actual SceneAnnotations, context identities, chooser hooks and THREE objects.
// Native host dimensions are controlled120x28, not browser layout/overlap proof.
async function fixture({count=30,tier='full',sketch=false,lateMeasurements=false,crowded=false,chrome=false},run){
 const prior={act:globalThis.IS_REACT_ACT_ENVIRONMENT,host:globalThis.__annotationDensityHost};
 const mounted=new Set(),compiled=new Map(),metrics={widthReads:0,heightReads:0,mounts:0,unmounts:0},reveal=[],reports=[],obstacles=[];let root,scene,fiber,timingReader,timingCurrent=true;let timingIsCurrent=()=>timingCurrent;
 const content=value=>Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):value==null?'':String(value);
 const Host=forwardRef(function Host({tag,...props},ref){
  const stable=useRef(null);if(!stable.current){stable.current={measureWidth:120,measureHeight:28,style:{},getBoundingClientRect:()=>({left:0,top:0,right:120,bottom:28,width:120,height:28})};Object.defineProperties(stable.current,{offsetWidth:{get(){metrics.widthReads++;return this.measureWidth;}},offsetHeight:{get(){metrics.heightReads++;return this.measureHeight;}}});}
  const node=stable.current;node.tag=tag;node.props=props;node.refCallback=ref;
  useLayoutEffect(()=>{metrics.mounts++;mounted.add(node);return()=>{metrics.unmounts++;mounted.delete(node);};},[]);
  useLayoutEffect(()=>{if(typeof ref==='function'){const cleanup=ref(node);return()=>{if(typeof cleanup==='function')cleanup();else ref(null);};}if(ref)ref.current=node;return()=>{if(ref)ref.current=null;};},[ref]);
  return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));
 });
 try{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.__annotationDensityHost=(type,props,...children)=>typeof type==='string'&&!['group','mesh','sphereGeometry','meshBasicMaterial','primitive'].includes(type)?React.createElement(Host,{...props,tag:type},...children):React.createElement(type,props,...children);
  async function compile(url){
   if(compiled.has(url.href))return compiled.get(url.href);
   const pending=(async()=>{let source=await readFile(url,'utf8');for(const [whole,binding,,name]of [...source.matchAll(/^import (.+?) from (['"])([^'"]+)\2;/gm)]){const target=name.startsWith('.')?new URL(name,url):null,href=target?.pathname.endsWith('.jsx')?await compile(target):target?.href??pathToFileURL(require.resolve(name)).href;source=source.replace(whole,`import ${binding} from ${JSON.stringify(href)};`);}source+='\nconst native=globalThis.__annotationDensityHost;';const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64')+'#annotation-density-'+(++serial);})();compiled.set(url.href,pending);return pending;
  }
  const {SceneAnnotations}=await import(await compile(new URL('../src/SceneAnnotations.jsx',import.meta.url)));
  const {PresentationBudgetContext}=await import(await compile(new URL('../src/ScenePresentationContext.jsx',import.meta.url)));
  let state=applyAction(initialState(),{id:'density-load',type:'load',payload:{genome:'custom',chrom:'density',start:100,sequence:'ACGT'.repeat(30),source:'SIMULATED',tracks:[]}});
  for(let boundary=1;boundary<=count;boundary++)state=applyAction(state,{id:'pin-'+boundary,type:'annotation',payload:{kind:'pin',boundary,label:'Dense pin '+boundary}});
  if(sketch)state=applyAction(state,{id:'saved-sketch',type:'annotation',payload:{kind:'locus-sketch',start:10,end:12,label:'Original sketch',points:[[0,0],[1,1]],plane:{origin:[0,0,0],quaternion:[0,0,0,1]}}});
  const original=structuredClone(state),selected=[],view={...state.view,center:130,span:60},workspaceId='density-owner';
  function Html({children,...props}){
   const measurement=React.Children.toArray(children).some(child=>React.isValidElement(child)&&(child.props['aria-hidden']===true||child.props['aria-hidden']==='true')),[ready,setReady]=useState(!lateMeasurements);
   useLayoutEffect(()=>{if(measurement)reveal.push(()=>setReady(true));},[measurement]);
   return measurement&&!ready?null:React.createElement(Host,{tag:'div',...props},children);
  }
  const canvas={width:900,height:700,getBoundingClientRect:()=>({left:0,top:0,width:900,height:700,right:900,bottom:700})};
  if(crowded||chrome){if(crowded)obstacles.push({getClientRects:()=>[{}],getBoundingClientRect:()=>canvas.getBoundingClientRect()});const popupRoot={querySelector:()=>null,querySelectorAll:()=>obstacles};canvas.ownerDocument=popupRoot;canvas.closest=()=>popupRoot;}
  root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:900,height:700,top:0,left:0},camera:{position:[0,0,30],fov:45},frameloop:'never',dpr:1,onCreated:value=>{fiber=value;scene=value.scene;}});
  let props={state,view,Html,workspaceId,onSelect:(...args)=>selected.push(args),onAnnotationDensityReport:report=>reports.push(report),readOnly:false};
  function TimingScope({value,children}){const owner=React.useMemo(()=>({}),[value.workspaceId,value.state.annotations,value.view]);return React.createElement(SceneAnnotationTimingProvider,{owner,isCurrent:timingIsCurrent},React.createElement(TimingProbe),children);}
  function TimingProbe(){timingReader=React.useContext(SceneAnnotationTimingContext).reader;return null;}
  const render=async patch=>{props={...props,...patch};await act(async()=>root.render(React.createElement(PresentationBudgetContext.Provider,{value:presentationBudgets[tier]},React.createElement(TimingScope,{value:props},React.createElement(SceneAnnotations,props)))));};
  await render({});
  const nodes=()=>[...mounted],labels=()=>nodes().filter(node=>node.props.className==='scene-annotation-label'),spheres=()=>{const out=[];scene.traverse(node=>{if(node.geometry?.type==='SphereGeometry')out.push(node);});return out;};
  await run({planIdentity:()=>timingReader.planIdentity,renewTimingCallback:()=>{timingIsCurrent=()=>timingCurrent;},preparation:()=>timingReader.read(),retireTiming:()=>{timingCurrent=false;},nodes,labels,spheres,selected,state,original,count,workspaceId,content,metrics,render,fiber,reports,obstacles,revealMeasurements:async()=>act(async()=>{for(const show of reveal)show();}),unmount:async()=>{await act(async()=>root.unmount());root=null;}});
  assert.deepEqual(state,original,'presentation never changes saved records, DNA or source');
 }finally{if(root)await act(async()=>root.unmount());if(prior.act===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior.act;if(prior.host===undefined)delete globalThis.__annotationDensityHost;else globalThis.__annotationDensityHost=prior.host;}
}

test('actual annotation captions respect existing reduced label budget independently of marker budget',()=>fixture({count:30,tier:'reduced'},async f=>{
 assert.equal(f.spheres().length,30,'original markers remain retained below50');
 assert.ok(f.labels().length<=presentationBudgets.reduced.labelCount,'existing reduced load-tier6caption upper bound must apply');
}));

test('dense<=50 original annotations retain accessible full-record inspection when captions collapse',()=>fixture({count:30,tier:'reduced'},async f=>{
 const picker=f.nodes().find(node=>node.tag==='select'&&node.props['aria-label']==='Inspect all locus annotations (30)');assert.ok(picker,'caption collapse requires full-record access even below marker ceiling');
 const options=f.nodes().filter(node=>node.tag==='option'&&node.props.value!=='');assert.equal(options.length,30);assert.equal(f.content(options.at(-1).props.children),'Dense pin 30 · Boundary 130');
 await act(async()=>picker.props.onChange({target:{value:'29'}}));assert.equal(f.selected.length,1);assert.equal(f.selected[0][0].id,'pin-30');assert.equal(f.selected[0][0].start,130);assert.equal(f.selected[0][0].end,130);assert.deepEqual(f.selected[0][0].inspectionTarget,{type:'saved-annotation',workspaceId:f.workspaceId,annotationId:'pin-30'});assert.equal(f.selected[0][1].zoom,false);
 await act(async()=>{picker.props.onKeyDown({key:'End',ctrlKey:true});picker.props.onChange({target:{value:'29'}});});assert.equal(f.selected.at(-1)[1].zoom,true);
 await act(async()=>picker.props.onChange({target:{value:'28'}}));assert.equal(f.selected.at(-1)[1].zoom,false,'Ctrl intent consumed once');
}));

test('dense disclosure separately accounts eligible records, marker cap and admitted captions',()=>fixture({count:51,tier:'reduced'},async f=>{
 assert.equal(f.spheres().length,50,'original50marker maximum remains unchanged');
 const summary=f.nodes().filter(node=>node.tag==='summary').map(node=>f.content(node.props.children)).find(value=>value.includes('locus annotations in view'));assert.ok(summary);
 assert.match(summary,/51 locus annotations in view/);assert.match(summary,/50 markers/,'rendered geometry count must not masquerade as caption count');
 assert.ok(summary.includes(`${f.labels().length} labels`),'caption count describes actual admitted native labels');
 assert.ok(summary.includes(`${51-f.labels().length} labels collapsed`),'all unlabelled original records remain explicitly accounted');
 const options=f.nodes().filter(node=>node.tag==='option'&&node.props.value!=='');assert.equal(options.length,51);
}));

test('unchanged committed renders and camera frames neither remeasure labels nor remount caption hosts',()=>fixture({count:30,tier:'reduced'},async f=>{
 assert.ok(f.labels().length>0,'controlled native dimensions must admit actual readable captions');
 const reads=[f.metrics.widthReads,f.metrics.heightReads],mounts=f.metrics.mounts;
 await f.render({});await act(async()=>{for(let index=0;index<12;index++)f.fiber.advance(index+1);});
 assert.deepEqual([f.metrics.widthReads,f.metrics.heightReads],reads,'no hidden per-commit/per-frame DOM dimension loop');assert.equal(f.metrics.mounts,mounts,'stable ref/plan does not remount native output');
 f.fiber.camera.position.x=200;f.fiber.camera.updateMatrixWorld();
 await act(async()=>f.fiber.advance(20));assert.equal(f.labels().length,0,'changed actual camera retires offscreen captions');assert.deepEqual([f.metrics.widthReads,f.metrics.heightReads],reads,'camera projection reuses cached intrinsic dimensions');
}));

test('actual label ResizeObserver invalidates cached widths once and queued retired callbacks are inert',async()=>{
 const previous={ResizeObserver:globalThis.ResizeObserver,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame},observers=[],queued=new Map();let serial=0;
 globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}observe(target){this.targets.add(target);}unobserve(target){this.targets.delete(target);}disconnect(){this.targets.clear();}};
 globalThis.requestAnimationFrame=callback=>{const id=++serial;queued.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>queued.delete(id);
 const flush=async()=>{const batch=[...queued.values()];queued.clear();await act(async()=>{for(const callback of batch)callback();});};
 try{await fixture({count:30,tier:'reduced'},async f=>{
  await flush();const observer=observers[0],before=f.labels().length;assert.ok(before>0);const measurements=f.nodes().filter(node=>node.props.className?.includes('scene-annotation-measure'));assert.equal(measurements.length,30);
  for(const node of measurements)node.measureWidth=10;
  const reads=f.metrics.widthReads;observer.callback();observer.callback();assert.equal(queued.size,1,'resize work is batched');assert.equal(f.metrics.widthReads,reads,'observer notification itself does not synchronously measure');await flush();assert.ok(f.labels().length>before,'actual changed widths admit additional original captions');assert.ok(f.labels().length<=6);
  const retiredCallback=observer.callback;await f.unmount();const after=f.metrics.widthReads;retiredCallback();await flush();assert.equal(f.metrics.widthReads,after,'late retired callbacks never read or publish');assert.equal(observer.targets.size,0);
 });}finally{for(const[key,value]of Object.entries(previous)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}}
});

test('long changed label content collapses safely, while empty annotation surfaces install no measurement work',async()=>{
 await fixture({count:3},async f=>{
  for(const node of f.nodes().filter(node=>node.props.className?.includes('scene-annotation-measure')))node.measureWidth=2000;
  const changed={...f.state,annotations:f.state.annotations.map(annotation=>({...annotation,label:'Changed original '+annotation.id}))};
  await f.render({state:changed});const measures=f.nodes().filter(node=>node.props.className?.includes('scene-annotation-measure'));assert.ok(measures.every(node=>f.content(node.props.children).startsWith('Changed original')));
  assert.equal(f.labels().length,0,'oversized actual intrinsic dimensions collapse, not truncate the visible text');assert.equal(f.nodes().filter(node=>node.tag==='option'&&node.props.value!=='').length,3);
  const removed={...changed,annotations:[]};await f.render({state:removed});const reads=[f.metrics.widthReads,f.metrics.heightReads];await act(async()=>f.fiber.advance(30));await f.render({state:removed});assert.deepEqual([f.metrics.widthReads,f.metrics.heightReads],reads);assert.equal(f.labels().length,0);
 });
});

test('collapsed original sketch retains deliberate guarded actions, never faces or erases merely by inspection',()=>fixture({count:50,tier:'reduced',sketch:true},async f=>{
 const faced=[],erased=[];await f.render({onAnnotationPresentation:(...args)=>faced.push(args),onRemoveAnnotation:id=>erased.push(id)});
 const choose=()=>f.nodes().find(node=>node.tag==='select');await act(async()=>choose().props.onChange({target:{value:'50'}}));assert.equal(f.selected.at(-1)[0].id,'saved-sketch');assert.deepEqual(faced,[]);assert.deepEqual(erased,[]);
 const face=f.nodes().find(node=>node.props['aria-label']==='Face sketch to view saved-sketch'),erase=f.nodes().find(node=>node.props['aria-label']==='Erase sketch saved-sketch');assert.ok(face);assert.ok(erase);
 await act(async()=>face.props.onClick());assert.equal(faced.length,1);assert.equal(faced[0][0],'saved-sketch');
 await f.render({workspaceId:'new-owner'});await act(async()=>{face.props.onClick();erase.props.onClick();});assert.equal(faced.length,1);assert.deepEqual(erased,[],'old owner action does not erase current saved records');
 await act(async()=>choose().props.onChange({target:{value:'50'}}));
 const currentErase=f.nodes().find(node=>node.props['aria-label']==='Erase sketch saved-sketch');assert.ok(currentErase);
 const replaced={...f.state,annotations:f.state.annotations.map(annotation=>annotation.id==='saved-sketch'?{...annotation,label:'Replaced original object'}:annotation)};
 await f.render({state:replaced});await act(async()=>currentErase.props.onClick());assert.deepEqual(erased,[],'sameID replacement retires the previous original-record capability');
 await f.render({state:{...replaced,annotations:replaced.annotations.filter(annotation=>annotation.id!=='saved-sketch')}});await act(async()=>currentErase.props.onClick());assert.deepEqual(erased,[],'removed original record cannot be erased through a retained callback');
 await f.render({state:f.state});
 await f.render({readOnly:true});await act(async()=>choose().props.onChange({target:{value:'50'}}));assert.equal(f.nodes().some(node=>node.props['aria-label']==='Face sketch to view saved-sketch'),false);assert.equal(f.nodes().some(node=>node.props['aria-label']==='Erase sketch saved-sketch'),false);
}));

test('actual viewport-size context changes recompute caption admission against current bounds',()=>fixture({count:3},async f=>{
 assert.ok(f.labels().length>0);await act(async()=>f.fiber.setSize(160,700));await act(async()=>f.fiber.advance(40));assert.equal(f.labels().length,0,'120px captions cannot fit the160px viewport usable width');assert.equal(f.nodes().filter(node=>node.tag==='option'&&node.props.value!=='').length,3);
}));

test('late committed portal measurement refs become usable without an unrelated parent refresh or resize',()=>fixture({count:30,tier:'reduced',lateMeasurements:true},async f=>{
 assert.equal(f.labels().length,0);assert.equal(f.metrics.widthReads,0,'parent committed before its portal measurement nodes existed');
 await f.revealMeasurements();
 assert.ok(f.labels().length>0,'late native-ref attachment must schedule current-owner admission itself');assert.ok(f.labels().length<=6);assert.equal(f.spheres().length,30);assert.equal(f.metrics.widthReads,30,'one batched attachment measures each actual caption once');
}));

test('fully obstructed disclosure placement reports external conventional fallback without an occluding scene panel',()=>fixture({count:30,tier:'reduced',crowded:true},async f=>{
 assert.equal(f.labels().length,0,'known viewport obstacle blocks all captions');
 assert.deepEqual(f.reports.at(-1),{external:true,eligible:30,markers:30,labels:0,collapsed:30});
 assert.equal(f.nodes().some(node=>node.props.className==='scene-annotation-overflow'||node.tag==='select'),false,'no floating disclosure/control covers protected DNA when no clear location exists');
 assert.equal(f.state.annotations.length,30,'all original records remain available to the existing manager, not a filtered replacement store');
 assert.equal(f.selected.length,0,'crowding does not automatically inspect, frame or mutate records');
}));

test('view-only revalidation reuses intrinsic dimensions and old ref callbacks cannot alter a new owner',()=>fixture({count:30,tier:'reduced'},async f=>{
 const measured=f.nodes().find(node=>node.props.className==='scene-annotation-measure'),oldRef=measured.refCallback,before=f.metrics.widthReads;
 await f.render({view:{...f.state.view,center:130,span:80}});assert.equal(f.metrics.widthReads,before,'view coordinates do not invalidate unchanged intrinsic node/content measurements');
 await f.render({workspaceId:'current-owner'});const current=f.metrics.widthReads,ids=f.labels().map(node=>f.content(node.props.children));await act(async()=>{oldRef({offsetWidth:9000,offsetHeight:9000});});assert.equal(f.metrics.widthReads,current);assert.deepEqual(f.labels().map(node=>f.content(node.props.children)),ids);
}));

test('opening-height resize switches to external fallback without mount/measure oscillation',async()=>{
 const previous=globalThis.ResizeObserver,observers=[];globalThis.ResizeObserver=class{constructor(callback){this.callback=callback;observers.push(this);}observe(){}unobserve(){}disconnect(){}};
 try{await fixture({count:30,tier:'reduced',chrome:true},async f=>{
  const panel=f.nodes().find(node=>node.props.className==='scene-annotation-overflow');assert.ok(panel);panel.measureHeight=220;
  for(const rect of [{left:0,top:0,right:900,bottom:200,width:900,height:200},{left:0,top:430,right:900,bottom:700,width:900,height:270}])f.obstacles.push({getClientRects:()=>[{}],getBoundingClientRect:()=>rect});
  await act(async()=>observers[0].callback());assert.equal(f.reports.at(-1)?.external,true);assert.equal(f.nodes().some(node=>node.props.className==='scene-annotation-overflow'),false);
  const mounts=f.metrics.mounts,reads=f.metrics.widthReads;await act(async()=>{for(let index=0;index<10;index++)f.fiber.advance(100+index);});assert.equal(f.metrics.mounts,mounts);assert.equal(f.metrics.widthReads,reads);assert.equal(f.selected.length,0);
 });}finally{if(previous===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=previous;}
});

test('actual annotation readiness waits for real measured caption commit and rejects external source retirement',()=>fixture({count:4,lateMeasurements:true},async f=>{assert.equal(f.preparation(),null,'caption presence without intrinsic measurements is not prepared');await f.revealMeasurements();assert.equal(f.preparation()?.complete,true,'actual measured current caption plan can supply completion');const identity=f.planIdentity();f.renewTimingCallback();await f.render({color:'#ffffff'});assert.equal(f.planIdentity(),identity,'current-reader replacement does not invent a new configured annotation plan');f.retireTiming();assert.equal(f.preparation(),null,'external source retirement refuses without another React commit');}));
