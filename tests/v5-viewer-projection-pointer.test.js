import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {readGenomicProjection,readGenomicPointer,keyboardViewIntent} from '../shared/viewer-navigation.js';
import {localXAtCoordinate} from '../src/scene-targets.js';
const rectangle={left:20,top:30,width:800,height:600};
function camera(position=[0,0,30]){const value=new PerspectiveCamera(36,rectangle.width/rectangle.height,.1,1000);value.position.fromArray(position);value.lookAt(0,0,0);value.updateMatrixWorld();return value;}
function pixel(value,point){const projected=point.clone().project(value);return {x:rectangle.left+(projected.x+1)/2*rectangle.width,y:rectangle.top+(1-projected.y)/2*rectangle.height};}
test('real camera ray maps sequence pointer on both strands and rotated camera without screen-x approximation',()=>{
 for(const strand of ['+','-'])for(const position of [[0,0,30],[8,4,30],[-6,3,-30]]){
  const value=camera(position),view={center:500,span:200},coordinate=540,options={view,strand,level:'sequence'},point=new Vector3(localXAtCoordinate(coordinate,view)*(strand==='-'?-1:1),0,0),result=readGenomicPointer(value,rectangle,pixel(value,point),options);assert.ok(Math.abs(result-coordinate)<1e-8);
  const projection=readGenomicProjection(value,options),next=keyboardViewIntent({key:'ArrowRight',view,projection});assert.equal(Math.sign(next.view.center-view.center),Math.sign((projection[1].coordinate-projection[0].coordinate)/(projection[1].x-projection[0].x)));
 }
});
test('chromosome projection uses actual horizontal full-source rod rather than sequence strand or view span',()=>{
 const value=camera(),view={center:400,span:200},state={genome:'custom',chrom:'SIMULATED',start:100,sequence:'A'.repeat(1000)},options={view,state,chromosomes:[],level:'chromosome'},coordinate=700,point=new Vector3((coordinate-state.start)/state.sequence.length*22-11,0,0);
 const plus=readGenomicProjection(value,{...options,strand:'+'}),minus=readGenomicProjection(value,{...options,strand:'-'});assert.deepEqual(plus,minus,'ChromosomeOverview does not reverse its actual rod on display-strand toggle');assert.deepEqual(plus.map(item=>item.coordinate),[100,1100]);assert.ok(Math.abs(readGenomicPointer(value,rectangle,pixel(value,point),options)-coordinate)<1e-8);
 const reference={...options,state:{genome:'hg38',chrom:'chr1',start:100,sequence:''},chromosomes:[{name:'chr1',size:2000}]};assert.deepEqual(readGenomicProjection(value,reference).map(item=>item.coordinate),[0,2000]);assert.equal(readGenomicProjection(value,{...reference,chromosomes:[]}),null);
});
test('outside/invalid pointer, unavailable genome axis and behind/edge-on camera never invent an anchor',()=>{
 const value=camera(),options={view:{center:500,span:200},strand:'+',level:'sequence'},center=pixel(value,new Vector3());assert.equal(readGenomicPointer(value,rectangle,{x:19,y:30},options),null);assert.equal(readGenomicPointer(value,{...rectangle,width:0},center,options),null);assert.equal(readGenomicPointer(value,rectangle,{x:NaN,y:100},options),null);assert.equal(readGenomicProjection(value,{...options,level:'genome'}),null);assert.equal(readGenomicPointer(value,rectangle,center,{...options,level:'genome'}),null);
 const edge=camera([30,0,0]);assert.equal(readGenomicPointer(edge,rectangle,center,options),null);assert.equal(keyboardViewIntent({key:'ArrowRight',view:options.view,projection:readGenomicProjection(edge,options)}).status,'unavailable');
 value.lookAt(0,0,60);value.updateMatrixWorld();assert.equal(readGenomicProjection(value,options),null);
});
