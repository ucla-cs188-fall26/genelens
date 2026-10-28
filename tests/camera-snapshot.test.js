import test from 'node:test';import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3,Scene,Mesh,BoxGeometry,MeshBasicMaterial,InstancedMesh,Matrix4} from 'three';
import {attachCameraSnapshot,CAMERA_SNAPSHOT_EVENT} from '../shared/camera-snapshot.js';
test('diagnostic reads immutable copies without updating camera; projection agrees with THREE',()=>{
  const camera=new PerspectiveCamera(36,1.4,.1,1000),target=new Vector3(0,0,0);camera.position.set(8,5,24);camera.lookAt(target);camera.updateMatrixWorld();
  const before=camera.toJSON();camera.updateMatrixWorld=()=>{throw Error('No writes');};camera.updateProjectionMatrix=()=>{throw Error('No writes');};
  const canvas=new EventTarget(),dispose=attachCameraSnapshot(canvas,()=>({camera,target}));const point=[4,0,0],detail={point};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail}));
  new Vector3(...point).project(camera).toArray().forEach((value,index)=>assert.ok(Math.abs(value-detail.snapshot.projected[index])<1e-12));assert.deepEqual(camera.toJSON(),before);assert.ok(Object.isFrozen(detail.snapshot.position));
  camera.position.x=9;target.x=1;point[0]=7;assert.equal(detail.snapshot.position[0],8);assert.equal(detail.snapshot.target[0],0);assert.equal(detail.snapshot.point[0],4);
  dispose();const next={point:[1,2,3]};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:next}));assert.equal(next.snapshot,undefined);
});
test('invalid diagnostic point never invokes camera reader',()=>{const canvas=new EventTarget(),dispose=attachCameraSnapshot(canvas,()=>{throw Error('No read');});for(const point of [null,[1,2],[1,2,NaN]])canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:{point}}));dispose();});
test('resource diagnostics are copied on demand and are not total memory estimates',()=>{const canvas=new EventTarget(),camera=new PerspectiveCamera(),renderer={info:{memory:{geometries:3,textures:4},programs:[{}]}},detail={point:[0,0,-2]};let reads=0;const dispose=attachCameraSnapshot(canvas,()=>{reads++;return {camera,renderer};});assert.equal(reads,0);canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail}));assert.deepEqual(detail.snapshot.resources,{geometries:3,textures:4,programs:1});renderer.info.memory.textures=9;assert.equal(detail.snapshot.resources.textures,4);assert.ok(Object.isFrozen(detail.snapshot.resources));dispose();});

test('geometry inspection is opt-in, finite, bounded copied metadata from actual visible ray intersections',()=>{
  const camera=new PerspectiveCamera(40,1,.1,100);camera.position.z=10;camera.updateMatrixWorld();const scene=new Scene();
  for(let index=0;index<40;index++){const mesh=new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial());mesh.position.z=-index*.1;mesh.userData.genomicTarget='sequence';mesh.userData.diagnosticRole='fixture-role'.repeat(30);scene.add(mesh);}
  const hidden=new Mesh(new BoxGeometry(2,2,2),new MeshBasicMaterial());hidden.visible=false;scene.add(hidden);scene.updateMatrixWorld();
  const beforeCamera=camera.toJSON(),beforeMetadata=scene.children.map(mesh=>JSON.stringify(mesh.userData));
  const canvas=new EventTarget(),off=attachCameraSnapshot(canvas,()=>({camera,scene}));
  const normal={point:[0,0,0]};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:normal}));assert.equal(normal.snapshot.geometry,undefined);
  const detail={point:[0,0,0],inspectGeometry:true};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail}));
  assert.equal(detail.snapshot.geometry.hits.length,32);assert.equal(detail.snapshot.geometry.truncated,true);assert.ok(detail.snapshot.geometry.hits.every(hit=>hit.genomicTarget==='sequence'&&hit.uuid!==hidden.uuid&&!('object' in hit)));assert.ok(Object.isFrozen(detail.snapshot.geometry.hits[0].point));
  assert.ok(detail.snapshot.geometry.hits.every(hit=>hit.diagnosticRole==='fixture-role'.repeat(30).slice(0,160)));
  const empty={point:[5,5,0],inspectGeometry:true};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:empty}));assert.equal(empty.snapshot.geometry.total,0);
  assert.deepEqual(camera.toJSON(),beforeCamera);assert.deepEqual(scene.children.map(mesh=>JSON.stringify(mesh.userData)),beforeMetadata);
  off();for(const mesh of scene.children){mesh.geometry.dispose();mesh.material.dispose();}
});

test('declared sequence probes read current actual instance centers rather than a blank world center or hidden pick plane',()=>{
 const scene=new Scene(),camera=new PerspectiveCamera(40,1,.1,100);camera.position.z=10;camera.updateMatrixWorld();const mesh=new InstancedMesh(new BoxGeometry(.15,.8,.1),new MeshBasicMaterial(),80),matrix=new Matrix4();let current=true;
 mesh.userData={genomicTarget:'sequence',diagnosticRole:'sequence-half-bond',readSequenceSample:instanceId=>({coordinate:1000+Math.floor(instanceId/2)+.5,isCurrent:current})};for(let index=0;index<80;index++)mesh.setMatrixAt(index,matrix.makeTranslation((index-40)*.3+.1,.5,0));mesh.instanceMatrix.needsUpdate=true;scene.add(mesh);scene.updateMatrixWorld();const before=Array.from(mesh.instanceMatrix.array),canvas=new EventTarget(),off=attachCameraSnapshot(canvas,()=>({camera,scene})),ordinary={point:[0,0,2.2],inspectGeometry:true};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:ordinary}));assert.equal(ordinary.snapshot.sequenceSamples,undefined);assert.equal(ordinary.snapshot.geometry.total,0);
 const detail={point:[0,0,2.2],inspectGeometry:true,inspectSequenceSamples:true};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail}));const sample=detail.snapshot.sequenceSamples.samples[0];assert.equal(sample.instanceId,40);assert.equal(sample.coordinate,1020.5);assert.equal(sample.isCurrent,true);assert.ok(Object.isFrozen(sample.point));assert.ok(detail.snapshot.sequenceSamples.omittedInstances>0);const physical={point:sample.point,inspectGeometry:true};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:physical}));assert.ok(physical.snapshot.geometry.hits.some(hit=>hit.uuid===sample.uuid&&hit.instanceId===sample.instanceId&&hit.genomicTarget==='sequence'));assert.deepEqual(Array.from(mesh.instanceMatrix.array),before);
 current=false;const stale={point:[0,0,2.2],inspectSequenceSamples:true};canvas.dispatchEvent(new CustomEvent(CAMERA_SNAPSHOT_EVENT,{detail:stale}));assert.equal(stale.snapshot.sequenceSamples.samples.length,0);assert.equal('base' in sample,false);assert.equal('sequence' in sample,false);off();mesh.geometry.dispose();mesh.material.dispose();
});
