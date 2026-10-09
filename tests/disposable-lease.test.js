import test from 'node:test';import assert from 'node:assert/strict';
import {LineMaterial,LineGeometry,LineSegmentsGeometry,Line2,LineSegments2} from 'three-stdlib';
import {retainDisposable} from '../shared/disposable-lease.js';
test('geometry replacement and segment type changes do not dispose retained material',()=>{
  const scheduled=[],schedule=fn=>scheduled.push(fn),flush=()=>{while(scheduled.length)scheduled.shift()();};
  const material=new LineMaterial();let materialDisposals=0,geometryDisposals=0;material.addEventListener('dispose',()=>materialDisposals++);const releaseMaterial=retainDisposable(material,schedule);
  for(let i=0;i<20;i++){const geometry=i%2?new LineGeometry():new LineSegmentsGeometry();geometry.setPositions([0,0,0,i+1,1,0]);geometry.addEventListener('dispose',()=>geometryDisposals++);const line=i%2?new Line2(geometry,material):new LineSegments2(geometry,material);line.computeLineDistances();const release=retainDisposable(geometry,schedule);assert.equal(line.material,material);release();flush();assert.equal(materialDisposals,0);}
  assert.equal(geometryDisposals,20);releaseMaterial();flush();assert.equal(materialDisposals,1);releaseMaterial();flush();assert.equal(materialDisposals,1);
});
test('StrictMode effect replay retains resources, final unmount disposes exactly once',()=>{
  const scheduled=[],schedule=fn=>scheduled.push(fn),material=new LineMaterial();let disposed=0;material.addEventListener('dispose',()=>disposed++);
  const releaseFirst=retainDisposable(material,schedule);releaseFirst();const releaseAgain=retainDisposable(material,schedule);scheduled.splice(0).forEach(fn=>fn());assert.equal(disposed,0);releaseAgain();scheduled.splice(0).forEach(fn=>fn());assert.equal(disposed,1);assert.throws(()=>retainDisposable(material,schedule),/already disposed/);
});
