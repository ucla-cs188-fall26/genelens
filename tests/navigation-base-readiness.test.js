import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {currentDetailedBaseModel,observeNavigationBases} from '../src/navigation-base-observer.js';
import {observeNavigationFrame} from '../src/navigation-frame-observer.js';
import {observeSceneAfterRender} from '../src/scene-after-render-observer.js';
const points=()=>[{coord:.5,base:'N',isCurrent:()=>true},{coord:1.5,base:'R',isCurrent:()=>true}];
const mesh=()=>({visible:true,count:4,raycast(){},userData:{genomicTarget:'sequence',readyBases:[true,true]}});
function fixture(){const marks=[],original=function(...args){assert.equal(this,scene);assert.deepEqual(args,['original']);return 7;},scene={isScene:true,onAfterRender:original},canvas={dataset:{interactionReady:'true'},getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}),ownerDocument:{elementFromPoint:()=>canvas}},value={points:points(),detailed:true,letters:{visible:true,count:4},pickTargets:mesh(),bonds:mesh()};let live=true;const measurement={isCurrent:()=>live,mark:stage=>{marks.push(stage);return true;}},observer=observeNavigationBases({scene,canvas,measurement,read:()=>value});return {marks,scene,canvas,value,measurement,original,observer,retire:()=>{live=false;},render:()=>scene.onAfterRender('original')};}
test('complete current detailed model and actual rendered glyph/pick/listener boundaries are all independently required',()=>{
 const f=fixture();f.value.letters.visible=false;assert.equal(f.render(),7);assert.deepEqual(f.marks,[]);f.value.letters.visible=true;f.value.letters.count=6;f.render();assert.deepEqual(f.marks,[]);f.value.letters.count=4;f.canvas.dataset.interactionReady='false';f.render();assert.deepEqual(f.marks,['exact-bases']);f.canvas.dataset.interactionReady='true';f.value.pickTargets.visible=false;f.value.bonds.visible=false;f.render();assert.deepEqual(f.marks,['exact-bases']);f.value.bonds.visible=true;f.render();assert.deepEqual(f.marks,['exact-bases','base-picking-ready']);f.render();assert.equal(f.marks.length,2);f.observer.dispose();assert.equal(f.scene.onAfterRender,f.original);
});
test('sparse/partial/forged ambiguity/obsolete models never become exact merely because a frame completed',()=>{
 for(const change of [v=>v.detailed=false,v=>v.points[1].base=null,v=>v.points[1].base='?',v=>v.points[1].coord=2.5,v=>v.points[1].isCurrent=()=>false,v=>v.points[1].isCurrent=()=>{throw Error('retired');}]){const f=fixture();change(f.value);f.render();assert.deepEqual(f.marks,[]);f.observer.dispose();}
 assert.equal(currentDetailedBaseModel(points(),true),true);const f=fixture();f.retire();f.render();assert.deepEqual(f.marks,[]);f.observer.dispose();
});
test('frame and base observers share one callback across either cleanup order without clobber or disposed chains',()=>{
 for(const order of [[0,1],[1,0]]){const f=fixture(),wrapper=f.scene.onAfterRender,frame=observeNavigationFrame({scene:f.scene,measurement:f.measurement});assert.equal(f.scene.onAfterRender,wrapper);frame.begin();f.render();assert.deepEqual(f.marks,['critical-frame-start','exact-bases','base-picking-ready','critical-frame-end']);const stops=[()=>f.observer.dispose(),()=>frame.dispose()];stops[order[0]]();assert.equal(f.scene.onAfterRender,wrapper);stops[order[1]]();assert.equal(f.scene.onAfterRender,f.original);}
 const scene={isScene:true,onAfterRender(){throw Error('original renderer failure');}},stop=observeSceneAfterRender(scene,()=>assert.fail('failed render reported ready'));assert.throws(()=>scene.onAfterRender(),/original renderer failure/);stop();
});
test('shared observation retires reentrant listeners and never overwrites an external replacement',()=>{
 const events=[],original=()=>9,scene={isScene:true,onAfterRender:original};let stopSecond;const stopFirst=observeSceneAfterRender(scene,()=>{events.push('first');stopSecond();});stopSecond=observeSceneAfterRender(scene,()=>events.push('second'));assert.equal(scene.onAfterRender(),9);assert.deepEqual(events,['first']);const external=()=>10;scene.onAfterRender=external;stopFirst();assert.equal(scene.onAfterRender,external);
});
test('actual molecular parent forwards only its original navigation measurement and committed base refs',async()=>{
 const s=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8');assert.match(s,/function Molecule\(\{ navigationMeasurement,/);assert.match(s,/<BasePairs navigationMeasurement=\{navigationMeasurement\} points=\{points\} geometryPoints=\{geometryPoints\}/);assert.match(s,/<NavigationBaseTiming measurement=\{navigationMeasurement\} points=\{points\} detailed=\{detailed\} letters=\{letters\} pickTargets=\{pickTargets\} bonds=\{bonds\}/);assert.equal((s.match(/<NavigationBaseTiming /g)||[]).length,1);
});
