import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BoxGeometry,MeshBasicMaterial,InstancedMesh,Mesh,Matrix4,PerspectiveCamera,Scene} from 'three';
import {Line2,LineGeometry,LineMaterial} from 'three-stdlib';
import {attachCameraSnapshot,CAMERA_SNAPSHOT_EVENT} from '../shared/camera-snapshot.js';

const helper=await readFile(new URL('../e2e/helpers/visible-sequence-contact.js',import.meta.url),'utf8');
const predicateSource=helper.slice(helper.indexOf('function declaredSequenceHit('),helper.indexOf('export async function findVisibleSequenceContact'));
assert.ok(predicateSource.startsWith('function declaredSequenceHit('));
const declaredSequenceHit=Function(`${predicateSource};return declaredSequenceHit;`)();

test('actual THREE instanced bond snapshot admits exact Mesh instance and independently declared base',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(45,1,.1,100);camera.position.set(0,0,10);camera.updateMatrixWorld();
 const geometry=new BoxGeometry(.1,.5,.1),material=new MeshBasicMaterial(),bonds=new InstancedMesh(geometry,material,2);
 bonds.userData={genomicTarget:'sequence'};bonds.setMatrixAt(0,new Matrix4().makeTranslation(-1,0,0));bonds.setMatrixAt(1,new Matrix4().makeTranslation(1,0,0));scene.add(bonds);scene.updateMatrixWorld(true);
 const canvas=new EventTarget(),detach=attachCameraSnapshot(canvas,()=>({camera,scene})),state={start:0,view:{center:60,span:36}};
 const snapshot=()=>{const event=new Event(CAMERA_SNAPSHOT_EVENT);event.detail={point:[1,0,0],inspectGeometry:true};canvas.dispatchEvent(event);return event.detail.snapshot;};
 try{
  assert.equal(bonds.isInstancedMesh,true);assert.equal(bonds.type,'Mesh');
  const actual=snapshot();assert.equal(actual.geometry.truncated,false);assert.equal(actual.geometry.total,actual.geometry.hits.length);
  const hit=actual.geometry.hits.find(hit=>hit.genomicTarget);assert.equal(hit.type,'Mesh');assert.equal(hit.instanceId,1);assert.equal(Math.floor(60+hit.point[0]/22*36),61);
  assert.equal(declaredSequenceHit(actual,state,61,1),hit);
  assert.equal(declaredSequenceHit(actual,state,61,0),null,'Wrong half/index remains rejected');
  assert.equal(declaredSequenceHit(actual,state,62,1),null,'Wrong independently expected base remains rejected');
  const refreshed=snapshot();assert.equal(declaredSequenceHit(refreshed,state,61,1)?.uuid,hit.uuid,'Same actual instance survives read-only refresh');
  const evidence=new Mesh(geometry,material);evidence.userData={genomicTarget:'evidence'};evidence.position.set(.8,0,2);evidence.scale.x=5;scene.add(evidence);scene.updateMatrixWorld(true);
  assert.equal(snapshot().geometry.hits.find(hit=>hit.genomicTarget)?.genomicTarget,'evidence');assert.equal(declaredSequenceHit(snapshot(),state,61,1),null,'Nearer evidence cannot be replaced with a convenient bond');
  evidence.userData={genomicTarget:'sequence'};assert.equal(snapshot().geometry.hits.find(hit=>hit.genomicTarget)?.instanceId,null);assert.equal(declaredSequenceHit(snapshot(),state,61,1),null,'Ordinary Mesh without integer instance metadata cannot impersonate instanced DNA');
 }finally{detach();geometry.dispose();material.dispose();}
});

test('coarse native absence checks use actual integer instance metadata, not nonexistent type name',async()=>{
 const source=await readFile(new URL('../e2e/v4-cross-geometry-selection.spec.js',import.meta.url),'utf8');
 assert.equal(source.includes("hit.type==='InstancedMesh'"),false);
 assert.equal((source.match(/hit\.genomicTarget==='sequence'&&Number\.isInteger\(hit\.instanceId\)/g)||[]).length,2,'Both initial and same-point refreshed coarse rays reject actual instanced hits');
});

test('fixed coarse off-stroke rays avoid actual retained selection Line2 chrome without weakening blankness',async()=>{
 const interaction=await readFile(new URL('../src/SceneInteraction.jsx',import.meta.url),'utf8');
 assert.match(interaction,/\[\[start,bottom,\.03\],\[end,top,\.03\]\]/);
 assert.match(interaction,/bottom=\{-2\.1\} top=\{2\} lineWidth=\{2\}/);
 const scene=new Scene(),camera=new PerspectiveCamera(36,1440/1000,.1,100);camera.position.set(0,2,21);camera.lookAt(0,0,0);camera.updateMatrixWorld();
 const resources=[],x=base=>(base-60)/4000*22;
 for(const [start,end,bottom,top,width] of [[50,50,-2.1,2,2],[69,69,-2.1,2,2],[50,69,-1.9,-1.9,3]]){
  const geometry=new LineGeometry().setPositions([x(start),bottom,.03,x(end),top,.03]),material=new LineMaterial({linewidth:width,worldUnits:false});material.resolution.set(1440,1000);resources.push(geometry,material);scene.add(new Line2(geometry,material));
 }
 scene.updateMatrixWorld(true);const canvas=new EventTarget(),detach=attachCameraSnapshot(canvas,()=>({camera,scene}));
 const inspect=point=>{const event=new Event(CAMERA_SNAPSHOT_EVENT);event.detail={point,inspectGeometry:true};canvas.dispatchEvent(event);return event.detail.snapshot;};
 try{
  const old=inspect([x(50.5),.8,0]);assert.equal(old.geometry.truncated,false);assert.equal(old.geometry.hits.length,old.geometry.total);assert.ok(old.geometry.hits.some(hit=>hit.type==='Line2'&&hit.diagnosticRole===null&&hit.genomicTarget===null),'Old supposed blank genuinely intersects untagged selection chrome');
  for(const point of [[x(80.5),3.5,0],[x(90.5),3.5,0]]){const shot=inspect(point);assert.equal(shot.geometry.truncated,false);assert.equal(shot.geometry.hits.length,0,'Fixed predeclared rays avoid known chrome; native test still rejects all unknown/non-grid hits');assert.equal(shot.geometry.total,0);assert.ok(shot.projected.every(Number.isFinite));assert.ok(shot.projected.slice(0,2).every(value=>value>=-1&&value<=1));}
 }finally{detach();for(const resource of resources)resource.dispose();}
});
