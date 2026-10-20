import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Raycaster,Vector2,Vector3} from 'three';
import {Line2,LineGeometry,LineMaterial} from 'three-stdlib';
import {mountedHighlight} from './helpers/highlight-controller.js';

const renderer=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8');
const tag=renderer.match(/\{lines\.map[\s\S]*?<Line\s+key=\{i\}\s+userData=\{(\{genomicTarget:"sequence"\})\}/)?.[1];
assert.ok(tag,'Actual rendered DNA backbones declare sequence ownership');
const descriptor=()=>Function(`return (${tag});`)();

test('actual Line2 backbone uses rendered pixel width, not a world-space picking band',()=>{
 const geometry=new LineGeometry().setPositions([-11,.025,0,11,.025,0]);
 const material=new LineMaterial({linewidth:1,worldUnits:false});material.resolution.set(1000,800);
 const line=new Line2(geometry,material);line.userData=descriptor();line.updateMatrixWorld(true);
 return mountedHighlight(async f=>{
  try{
   const ray=new Raycaster();ray.params.Line2={threshold:0};
   const hit=(x,y)=>{const p=new Vector3(x,y,0).project(f.camera);ray.setFromCamera(new Vector2(p.x,p.y),f.camera);return ray.intersectObject(line,false);};
   assert.ok(hit(0,.025).length,'Rendered stroke is a real intersection');
   assert.equal(hit(0,.2).length,0,'Nearby old-plane-band blank space is not a stroke');
   assert.equal(material.worldUnits,false);assert.equal(material.linewidth,1);
  }finally{geometry.dispose();material.dispose();}
 },{level:'sequence',length:4000,origin:0,interactionMode:'orbit'});
});

test('ordinary modes capture a real coarse backbone and extend off it, but reject nearby blank space',async()=>{
 for(const mode of ['orbit','inspect','select',undefined]){
  const ranges=[];
  await mountedHighlight(async f=>{
   const geometry=new LineGeometry().setPositions([-11,.025,0,11,.025,0]);
   const material=new LineMaterial({linewidth:1,worldUnits:false});material.resolution.set(1000,800);
   const line=new Line2(geometry,material);line.userData=descriptor();f.scene.add(line);f.scene.updateMatrixWorld(true);
   try{
    await f.pointer('pointerdown',0,1);assert.equal(f.captured,0);assert.deepEqual(ranges,[]);
    await f.pointer('pointerup',0,1);
    await f.pointer('pointerdown',0,.025);assert.equal(f.captured,1);assert.ok(ranges.length);
    await f.pointer('pointermove',2,1);await f.pointer('pointerup',2,1);
    assert.equal(f.captured,0);assert.equal(ranges.at(-1).final,true);
    assert.ok(ranges.at(-1).range.end-ranges.at(-1).range.start>1);
    assert.equal(f.document.annotations.length,0);
   }finally{f.scene.remove(line);geometry.dispose();material.dispose();}
  },{level:'sequence',length:4000,origin:0,interactionMode:mode,defaultInteraction:mode===undefined,
     actionFactory:()=>({onRange:(range,final)=>ranges.push({range,final})})});
 }
});
