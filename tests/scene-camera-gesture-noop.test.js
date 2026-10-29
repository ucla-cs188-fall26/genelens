import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {PerspectiveCamera,Vector3} from 'three';
import {PINCH_CONTROL_CLEANUP} from '../shared/genomic-pinch.js';
import {genomicPan} from '../shared/sequence-navigation.js';
const url=new URL('../src/GenomeScene.jsx',import.meta.url),source=await readFile(url,'utf8'),tree=parse(source,{sourceType:'module',plugins:['jsx']}),controls=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='JSXElement'&&node.openingElement.name?.name==='OrbitControls')controls.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}walk(tree);assert.equal(controls.length,1);
const bindings={};for(const node of tree.program.body.filter(node=>node.type==='ImportDeclaration'&&node.source.value.endsWith('/camera-gesture-pose.js'))){Object.assign(bindings,await import(new URL(node.source.value,url)));}
const handlers=Object.fromEntries(['onStart','onChange','onEnd'].map(name=>{const expression=controls[0].openingElement.attributes.find(item=>item.name?.name===name).value.expression;return [name,new Function('env','with(env){return ('+source.slice(expression.start,expression.end)+');}')];}));
function fixture(){const camera=new PerspectiveCamera(),target=new Vector3(0,0,0),changes=[],pans=[];camera.position.set(0,.5,23.242922546375613);const control={object:camera,target,update(){}},env={...bindings,controls:{current:control},cameraGesture:{current:false},cameraGestureOrigin:{current:null},recentering:{current:false},level:'sequence',PINCH_CONTROL_CLEANUP,genomicPan,props:{interactionMode:'orbit',strand:'+',view:{camera:null,span:200},onCameraChange:value=>changes.push(value),onGenomicPan:(value,camera)=>pans.push({value,camera})}};return {env,camera,target,changes,pans,start:()=>handlers.onStart(env)(),change:()=>handlers.onChange(env)(),end:()=>handlers.onEnd(env)()};}
test('actual Orbit start/end with no physical movement does not serialize initial auto-framed camera',()=>{
 const f=fixture();f.start();assert.equal(f.env.cameraGesture.current,true);f.end();assert.equal(f.env.cameraGesture.current,false);assert.deepEqual(f.changes,[],'stationary right-click is context intent, not a view update');
});
test('actual changed physical camera gesture keeps original camera publication and copied vectors',()=>{
 const f=fixture();f.start();f.camera.position.y+=2;f.target.y+=2;f.end();assert.deepEqual(f.changes,[{position:[0,2.5,23.242922546375613],target:[0,2,0]}]);f.camera.position.y=9;assert.equal(f.changes[0].position[1],2.5);
});
test('actual replay camera controls retain local pan and rotation independently of genomic wheel restrictions',()=>{
 const attributes=controls[0].openingElement.attributes;for(const name of ['enablePan','enableRotate'])assert.equal(attributes.find(item=>item.name?.name===name)?.value,null);
 const expression=attributes.find(item=>item.name?.name==='enabled').value.expression,enabled=Function('props','return ('+source.slice(expression.start,expression.end)+');');assert.equal(enabled({interactionMode:'orbit',historyIndex:7}),true);
 const f=fixture();f.env.props.historyIndex=7;f.start();f.camera.position.y+=2;f.target.y+=2;f.end();assert.equal(f.changes.length,1,'original local camera gesture callback still runs in replay');
});
test('actual genomic pan recenter still publishes the original pan independently of end no-op elision',()=>{
 const f=fixture();f.start();f.camera.position.x+=1;f.target.x=1;f.change();assert.equal(f.pans.length,1);assert.equal(f.pans[0].value,genomicPan(1,200,'+'));assert.deepEqual(f.pans[0].camera,{position:[0,.5,23.242922546375613],target:[0,0,0]});f.end();assert.equal(f.pans.length,1);
});
test('actual cleanup and inactive gesture guards remain unchanged',()=>{
 for(const kind of ['cleanup','mode','inactive']){const f=fixture();if(kind!=='inactive')f.start();f.camera.position.y+=1;if(kind==='cleanup')f.env.controls.current[PINCH_CONTROL_CLEANUP]=true;if(kind==='mode')f.env.props.interactionMode='pin';f.end();assert.deepEqual(f.changes,[],kind);assert.equal(f.env.cameraGesture.current,false);}
});
test('a replaced controls instance or nonfinite physical pose cannot publish the old gesture',()=>{
 for(const kind of ['replacement','position','target']){const f=fixture();f.start();if(kind==='replacement'){const camera=new PerspectiveCamera();camera.position.set(5,4,3);f.env.controls.current={object:camera,target:new Vector3(),update(){}};}if(kind==='position')f.camera.position.x=NaN;if(kind==='target')f.target.y=Infinity;f.end();assert.deepEqual(f.changes,[],kind);assert.equal(f.env.cameraGestureOrigin.current,null);}
});
test('physical camera-only and target-only movement both remain deliberate view changes',()=>{
 for(const kind of ['position','target']){const f=fixture();f.start();if(kind==='position')f.camera.position.z+=1;else f.target.y+=1;f.end();assert.equal(f.changes.length,1,kind);}
});
for(const retired of [false,true])test(`actual held camera gesture cannot adopt a replacement callback (${retired?'original source retired':'original source current'})`,()=>{
 const f=fixture();let current=true,replacement=0;f.env.props.onCameraChange=value=>{if(current)f.changes.push(value);};f.start();current=!retired;f.env.props={...f.env.props,onCameraChange:()=>replacement++};f.camera.position.y+=1;f.end();assert.equal(replacement,0,'new render/source callback cannot inherit an old admitted gesture');assert.equal(f.changes.length,retired?0:1,'the original producer retains its own currentness guard');
});
