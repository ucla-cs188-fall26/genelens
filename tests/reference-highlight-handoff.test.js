import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {initialState,applyAction} from '../shared/model.js';
import {prepareBroadHighlight} from '../shared/broad-highlight.js';
const require=createRequire(import.meta.url),THREE=require('three');extend(THREE);
let source=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');
source=source.replace(/^import .* from ['"](.+)['"];$/gm,(line,spec)=>spec.includes('StableLine')?'const Line=()=>null;':line.replace(spec,spec.startsWith('.')?new URL('../src/'+spec,import.meta.url).href:pathToFileURL(require.resolve(spec)).href));
const {code}=await transform(source,{loader:'jsx',format:'esm'});
const {default:SceneInteraction}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function appHighlight(env){const marker='onReferenceHighlight={',start=app.indexOf(marker,app.indexOf('<GenomeScene'));assert.ok(start>=0);let depth=1,i=start+marker.length;const begin=i;for(;i<app.length;i++){if(app[i]==='{')depth++;if(app[i]==='}'&&!--depth)break;}assert.equal(depth,0);return Function(...Object.keys(env),`return (${app.slice(begin,i)});`)(...Object.values(env));}
class Pointer extends Event{constructor(type,{bubbles=true,cancelable=true,...fields}={}){super(type,{cancelable,bubbles});Object.assign(this,{pointerType:'mouse',button:0,buttons:type==='pointerup'?0:1,...fields});}}

async function exercise({center=2000,span=220,left=-3.05,right=3.05,metadata=true,mode='highlight',switchOwner=false,switchActor=false,edit=null}){
 const previous={window:globalThis.window,PointerEvent:globalThis.PointerEvent,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};Object.assign(globalThis,{window:new EventTarget(),PointerEvent:Pointer,IS_REACT_ACT_ENVIRONMENT:true});
 const canvas=new EventTarget(),captured=new Set();Object.assign(canvas,{width:1000,height:800,style:{},dataset:{},getBoundingClientRect:()=>({left:0,top:0,width:1000,height:800}),setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id)});
 const root=createRoot(canvas),calls=[],errors=[],ranges=[],statuses=[],controls={current:{enabled:true,target:new THREE.Vector3()}};
 let document=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'hg38',chrom:'chr1',start:1000,sequence:'ACGT',source:'SIMULATED'}}),workspaceId='w',userId='actor',camera;
 if(edit)document=applyAction(document,{id:'edit',type:'edit',payload:edit});
 const before=document.sequence,workRef={current:{id:'w',state:document}};
 const callback=appHighlight({prepareBroadHighlight,workRef,color:'#123456',activeStrand:'+',fail:message=>errors.push(message),action:async(type,payload)=>{calls.push(payload);document=applyAction(document,{id:'highlight',type,payload});workRef.current.state=document;}});
 function Html({children}){const visit=node=>{if(!node||typeof node!=='object')return;if(node.props?.role==='status')statuses.push(node.props.children);React.Children.toArray(node.props?.children).forEach(visit);};visit(children);return null;}
 // Real declared sequence geometry at the canonical source plane, including
 // the reference window outside the opened working fragment. No invented hit.
 const render=()=>act(async()=>root.render(React.createElement(React.Fragment,null,React.createElement('mesh',{userData:{genomicTarget:'sequence'}},React.createElement('planeGeometry',{args:[22,.6]}),React.createElement('meshBasicMaterial',{side:THREE.DoubleSide})),React.createElement(SceneInteraction,{state:document,workspaceId,userId,view:{center,span},sceneLevel:'sequence',interactionMode:mode,chromosomes:metadata?[{name:'chr1',size:10000}]:[],controls,onReferenceHighlight:callback,onReferenceRange:value=>ranges.push(value),Html}))));
 const send=(type,x)=>act(async()=>{const projected=new THREE.Vector3(x,0,0).project(camera);canvas.dispatchEvent(new Pointer(type,{pointerId:1,clientX:(projected.x+1)*500,clientY:(1-projected.y)*400}));});
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,28]},size:{width:1000,height:800,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{camera=state.camera;}});await render();await send('pointerdown',left);await send('pointermove',right);if(switchOwner||switchActor){if(switchOwner)workspaceId='other';if(switchActor)userId='other';await render();}await send('pointerup',right);assert.equal(document.sequence,before);assert.equal(captured.size,0);return {calls,errors,ranges,statuses,document};}
 finally{await act(async()=>root.unmount());for(const [key,value] of Object.entries(previous))if(value===undefined)delete globalThis[key];else globalThis[key]=value;}
}

test('actual sequence controller hands canonical reference context into App action with one absolute conversion',{timeout:60000},async()=>{
 for(const fixture of [{expected:[1969,2031]},{center:1002,span:22,left:-.5,right:4.5,expected:[1001,1007]}]){
  const result=await exercise(fixture);assert.deepEqual(result.errors,[]);assert.equal(result.calls.length,1);assert.equal(result.document.annotations.length,1);const anchor=result.calls[0].anchor;assert.equal(anchor.domain,'reference');assert.equal(anchor.assembly,'hg38');assert.equal(anchor.contig,'chr1');assert.deepEqual([anchor.start,anchor.end],fixture.expected);
 }
});

test('edited working offsets cannot fabricate reference placement on cross-window release',{timeout:60000},async()=>{
 for(const edit of [{start:1,end:1,sequence:'TT'},{start:1,end:2,sequence:''}]){
  const result=await exercise({center:1002,span:22,left:-.5,right:8.5,edit});assert.deepEqual(result.calls,[]);assert.match(result.statuses.at(-1),/not mapped.*not saved/);assert.equal(result.document.annotations.length,0);
  const outside=await exercise({edit});assert.equal(outside.calls.length,1,'an outside-start reference-owned drag remains immutable reference');assert.deepEqual([outside.calls[0].anchor.start,outside.calls[0].anchor.end],[1969,2031]);
 }
});

test('reference handoff rejects unknown extent and switched owner while non-annotation reference range keeps its contract',{timeout:60000},async()=>{
 const unknown=await exercise({metadata:false});assert.equal(unknown.calls.length,0);assert.equal(unknown.document.annotations.length,0);assert.match(unknown.statuses.at(-1),/verified source extent.*not saved/,'no fabricated chromosome extent is accepted');
 const switched=await exercise({switchOwner:true});assert.deepEqual(switched.calls,[]);assert.deepEqual(switched.errors,[]);
 const actor=await exercise({switchActor:true});assert.deepEqual(actor.calls,[]);assert.deepEqual(actor.errors,[]);
 const selection=await exercise({mode:'select'});assert.deepEqual(selection.calls,[]);assert.deepEqual(selection.ranges,[{genome:'hg38',chrom:'chr1',start:1969,end:2031}]);assert.equal('context' in selection.ranges[0],false);
});
