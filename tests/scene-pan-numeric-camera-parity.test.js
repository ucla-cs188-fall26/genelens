import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,OrthographicCamera,Object3D,Vector3} from 'three';
import {originalReadScenePan} from './helpers/scene-pan-original.js';
import {readScenePan as candidateReadScenePan} from '../shared/viewer-navigation.js';
const rectangle={left:17,top:31,width:1170,height:730},from={x:320,y:280},to={x:392,y:324};
function camera(type,variant){const c=type==='perspective'?new PerspectiveCamera(47,1.6,.07,1400):new OrthographicCamera(-13,11,8,-10,.07,1400);c.position.set(3,4,24);c.lookAt(new Vector3(1,.5,0));
 if(variant==='flags-mutated'){c.isPerspectiveCamera=type!=='perspective';c.isOrthographicCamera=type!=='orthographic';}
 if(variant==='up-roll'){c.up.set(.2,.8,.6);c.rotation.set(.3,-.2,.7,'YXZ');}
 if(variant==='parent'){const parent=new Object3D();parent.position.set(8,-3,2);parent.rotation.set(.3,.2,-.4);parent.scale.set(1.3,.8,2);parent.add(c);parent.updateMatrixWorld(true);}
 if(variant==='scale')c.scale.set(-1.2,.7,1.8);
 if(variant==='zero-scale')c.scale.set(0,.7,1.8);
 if(variant==='zoom-offset'){c.zoom=2.7;c.setViewOffset(1600,900,117,73,890,640);if(c.isPerspectiveCamera){c.filmOffset=4.7;c.filmGauge=41;}c.updateProjectionMatrix();}
 c.updateMatrixWorld(true);
 if(variant==='matrix-auto-off'){c.matrixAutoUpdate=false;c.position.set(9,11,14);c.matrixWorldNeedsUpdate=true;}
 if(variant==='world-auto-off'){c.matrixWorldAutoUpdate=false;c.matrixWorld.makeRotationY(.42).setPosition(7,-5,18);c.matrixWorldInverse.copy(c.matrixWorld).invert();c.matrixWorldNeedsUpdate=true;}
 if(variant==='both-auto-off'){c.matrixAutoUpdate=false;c.matrixWorldAutoUpdate=false;c.matrix.makeRotationZ(.2).setPosition(2,3,30);c.matrixWorld.makeRotationY(-.2).setPosition(-3,2,19);c.matrixWorldInverse.copy(c.matrixWorld).invert();c.matrixWorldNeedsUpdate=false;}
 if(variant==='custom-projection'){c.projectionMatrix.elements[8]+=.11;c.projectionMatrix.elements[9]-=.08;c.projectionMatrixInverse.copy(c.projectionMatrix).invert();}
 if(variant==='stale-projection'){c.zoom=3.9;c.near=.21;c.far=1900;c.projectionMatrix.elements[8]+=.11;}
 return c;
}
const variants=['plain','up-roll','parent','scale','zero-scale','zoom-offset','matrix-auto-off','world-auto-off','both-auto-off','custom-projection','stale-projection','flags-mutated'];
for(const type of ['perspective','orthographic'])for(const variant of variants)test(`original exact pan parity ${type} ${variant}`,()=>{
 const view={center:150,span:320,camera:{position:[2,4,21],target:[1,-2,0]},unknown:{whole:['X'.repeat(5001),null,{preserved:true}]},duplicates:[2,2,1]},options={view,strand:'-',level:'sequence',target:[4,2,0],cameraOverride:{position:[4,-2,27],target:[.5,1.3,-1]}};
 const expected=originalReadScenePan(camera(type,variant),rectangle,from,to,options),actual=candidateReadScenePan(camera(type,variant),rectangle,from,to,options);assert.deepEqual(actual,expected);if(actual){assert.equal(actual.view.unknown,view.unknown);assert.equal(actual.view.duplicates,view.duplicates);}
});
for(const override of [undefined,{position:[1,2],target:[0,0,0]},{position:[1,2,NaN],target:[0,0,0]}])test('omitted/invalid override retains original direct-camera behavior '+String(override?.position),()=>{const options={view:{center:150,span:320,unknown:{all:['KEEP',null]}},level:'chromosome',target:[0,0,0],cameraOverride:override};assert.deepEqual(candidateReadScenePan(camera('perspective','parent'),rectangle,from,to,options),originalReadScenePan(camera('perspective','parent'),rectangle,from,to,options));});
for(const type of ['perspective','orthographic'])test('irrelevant clone metadata failure correction '+type,()=>{const clean=camera(type,'parent'),source=camera(type,'parent'),cycle={};cycle.self=cycle;source.userData=cycle;const child=new Object3D();child.clone=()=>{throw Error('irrelevant child clone');};source.add(child);const options={view:{center:150,span:320,unknown:{whole:['KEEP',null]}},target:[0,0,0],cameraOverride:{position:[4,-2,27],target:[.5,1.3,-1]}};assert.throws(()=>originalReadScenePan(source,rectangle,from,to,options),/circular|cyclic/i);const actual=candidateReadScenePan(source,rectangle,from,to,options);assert.deepEqual(actual,originalReadScenePan(clean,rectangle,from,to,options));assert.equal(actual.view.unknown,options.view.unknown);});


test('custom constructor clone behavior remains the unchanged original fallback',()=>{
 class CustomCamera extends PerspectiveCamera{getWorldDirection(target){return super.getWorldDirection(target).applyAxisAngle(new Vector3(0,1,0),.1);}}
 const setup=()=>{const c=new CustomCamera(47,1.6,.07,1400);c.position.set(3,4,24);c.lookAt(new Vector3(1,.5,0));c.updateMatrixWorld(true);return c;},options={view:{center:150,span:320,unknown:{full:['KEEP',null]}},cameraOverride:{position:[4,-2,27],target:[.5,1.3,-1]}};assert.deepEqual(candidateReadScenePan(setup(),rectangle,from,to,options),originalReadScenePan(setup(),rectangle,from,to,options));
});
test('an original custom clone method remains the unchanged fallback',()=>{const setup=()=>{const c=camera('perspective','plain');c.clone=function(){const copy=PerspectiveCamera.prototype.clone.call(this);copy.projectionMatrixInverse.elements[0]*=1.15;return copy;};return c;},options={view:{center:150,span:320},cameraOverride:{position:[4,-2,27],target:[.5,1.3,-1]}};assert.deepEqual(candidateReadScenePan(setup(),rectangle,from,to,options),originalReadScenePan(setup(),rectangle,from,to,options));});


test('unused child clone failures no longer prevent the original numeric pan',()=>{const clean=camera('perspective','up-roll'),source=camera('perspective','up-roll');let calls=0;const child=new Object3D();child.clone=()=>{calls++;throw Error('irrelevant child clone');};source.add(child);const options={view:{center:150,span:320,unknown:{full:['KEEP',null]}},cameraOverride:{position:[4,-2,27],target:[.5,1.3,-1]}};assert.throws(()=>originalReadScenePan(source,rectangle,from,to,options),/irrelevant child clone/);assert.equal(calls,1);assert.deepEqual(candidateReadScenePan(source,rectangle,from,to,options),originalReadScenePan(clean,rectangle,from,to,options));assert.equal(calls,1,'numeric producer did not traverse or clone child metadata');});
