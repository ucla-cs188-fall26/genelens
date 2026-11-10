import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import {transform} from 'esbuild';
import {actualJsxCompiler} from './helpers/actual-jsx-module.js';
import {BASE_COLORS,complement} from '../shared/model.js';
const require=createRequire(import.meta.url),THREE=require('three');
extend(THREE);
// Mount the exact production component body with the actual Fiber reconciler.
// Isolate its module imports from the rest of the application, not its effects.
const source=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8');
const start=source.indexOf('function BasePairs('),end=source.indexOf('function Molecule(',start);
assert.ok(start>=0&&end>start);
const constantsStart=source.indexOf('const INSTANCE_CAPACITY'),constantsEnd=source.indexOf('function GeneStructure(',constantsStart);
assert.ok(constantsStart>=0&&constantsEnd>constantsStart);
const constants=source.slice(constantsStart,constantsEnd);
const timingModule=await actualJsxCompiler()(new URL('../src/NavigationBaseTiming.jsx',import.meta.url));
const component=`import NavigationBaseTiming from ${JSON.stringify(timingModule)};
import React,{useRef,useMemo,useLayoutEffect} from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)};
import {useFrame,useThree} from ${JSON.stringify(pathToFileURL(require.resolve('@react-three/fiber')).href)};
import THREE from ${JSON.stringify(pathToFileURL(require.resolve('three')).href)};
import {BASE_COLORS,complement} from ${JSON.stringify(new URL('../shared/model.js',import.meta.url).href)};
import {writeDirtyFloatComponent} from ${JSON.stringify(new URL('../shared/dirty-float-attribute.js',import.meta.url).href)};
import {beginPhaseRender,endPhaseRender} from ${JSON.stringify(new URL('../shared/phase-diagnostic.js',import.meta.url).href)};
${constants}\n${source.slice(start,end)}\nexport default BasePairs;`;
const {code}=await transform(component,{loader:'jsx',format:'esm'});
const {default:BasePairs}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('actual BasePairs keeps biological colors while selection, source, theme and strand change',async()=>{
  const oldDocument=globalThis.document;
  globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({fillText(){}})})};
  const canvas={width:640,height:480},root=createRoot(canvas);
  let scene;
  const props={points:[{coord:100,x:-1,a:[-1,1,.3],b:[-1,-1,-.3],base:'A'},{coord:101,x:1,a:[1,1,.4],b:[1,-1,-.4],base:'G'}],
    detailed:true,skeleton:false,labels:true,radialScale:1,chrom:'synthetic',onSelect(){},onHover(){},interactionMode:'select',onRange(){},selectedRange:{start:0,end:1},editableStart:100,editableLength:2};
  try{
    await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:640,height:480,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});
    const render=async patch=>{Object.assign(props,patch);await act(async()=>root.render(React.createElement(BasePairs,props)));};
    await render({});
    const meshes=()=>scene.children[0].children;
    const [picks,bonds,sugars,letters]=meshes();
    for(const mesh of meshes()){assert.equal(mesh.count,4);assert.ok(mesh.boundingSphere?.radius>0);}
    const colorAt=(mesh,index)=>{const color=new THREE.Color();mesh.getColorAt(index,color);return color.toArray();};
    const expectedColor=value=>new THREE.Color(value).toArray();
    const close=(a,b)=>a.forEach((value,index)=>assert.ok(Math.abs(value-b[index])<1e-6));
    close(colorAt(bonds,0),expectedColor(BASE_COLORS.A));close(colorAt(bonds,2),expectedColor(BASE_COLORS.G));
    assert.equal(letters.geometry.attributes.glyph.getX(0),0);assert.equal(letters.geometry.attributes.glyph.getX(1),3);
    const originalMatrices=meshes().map(mesh=>Array.from(mesh.instanceMatrix.array));
    const versions=meshes().map(mesh=>mesh.instanceMatrix.version),glyphVersion=letters.geometry.attributes.glyph.version,letterVersion=letters.geometry.attributes.letterColor.version;
    const calls={matrix:0,bounds:0,colors:0};
    for(const mesh of meshes())for(const [method,key]of [['setMatrixAt','matrix'],['computeBoundingSphere','bounds'],['setColorAt','colors']]){const original=mesh[method];mesh[method]=function(...args){calls[key]++;return original.apply(this,args);};}
    await render({selectedRange:{start:1,end:2}});
    assert.deepEqual(calls,{matrix:0,bounds:0,colors:0});
    assert.deepEqual(meshes().map(mesh=>mesh.instanceMatrix.version),versions);
    assert.deepEqual(meshes().map(mesh=>Array.from(mesh.instanceMatrix.array)),originalMatrices);
    assert.equal(letters.geometry.attributes.glyph.version,glyphVersion);assert.equal(letters.geometry.attributes.letterColor.version,letterVersion);
    close(colorAt(bonds,0),expectedColor(BASE_COLORS.A));close(colorAt(bonds,2),expectedColor(BASE_COLORS.G));
    const selectionColorVersion=bonds.instanceColor.version;await render({selectedRange:{start:1,end:2}});assert.equal(bonds.instanceColor.version,selectionColorVersion,'same selection values do not upload unchanged colors');
    await render({selectedIntervals:[{start:0,end:1}],theme:'light'});
    assert.equal(calls.matrix,0);assert.equal(calls.bounds,0);
    close(colorAt(bonds,0),expectedColor('#147e68'));close(colorAt(bonds,2),expectedColor('#6544a0'));
    await render({editableStart:99});
    close(colorAt(bonds,0),expectedColor('#147e68')); // same absolute point now outside interval
    assert.equal(calls.matrix,0);assert.equal(calls.bounds,0);
    await render({displayedStrand:'-'});
    assert.equal(calls.bounds,4);assert.ok(calls.matrix>=16);
    assert.equal(letters.geometry.attributes.glyph.getX(0),3);assert.equal(letters.geometry.attributes.glyph.getX(1),0);
    const letterTransform=new THREE.Matrix4();letters.getMatrixAt(0,letterTransform);assert.ok(letterTransform.elements[0]<0);
    const beforeBounds=calls.bounds,beforeMatrix=calls.matrix;
    await render({geometryPoints:props.points});
    // Simulate Three consuming the previous frame's pending ranges; subsequent
    // effects must limit updates to edited attributes, not the fixed capacity.
    for(const attribute of [bonds.instanceColor,letters.geometry.attributes.glyph,letters.geometry.attributes.letterColor])attribute.clearUpdateRanges();
    const beforeGlyph=letters.geometry.attributes.glyph.version;
    await render({points:props.points.map((point,index)=>index===0?{...point,base:'T'}:point)});
    assert.equal(calls.bounds,beforeBounds);assert.equal(calls.matrix,beforeMatrix);
    assert.ok(letters.geometry.attributes.glyph.version>beforeGlyph,'sequence-only changes still upload glyphs');
    assert.equal(letters.geometry.attributes.glyph.getX(0),0,'reverse strand T immediately displays A');
    close(colorAt(bonds,0),expectedColor('#147e68'));
    assert.deepEqual(letters.geometry.attributes.glyph.updateRanges,[{start:0,count:2}]);
    assert.deepEqual(letters.geometry.attributes.letterColor.updateRanges,[{start:0,count:6}]);assert.deepEqual(bonds.instanceColor.updateRanges,[{start:0,count:6}]);
    const dirtyAttributes=[bonds.instanceColor,letters.geometry.attributes.glyph,letters.geometry.attributes.letterColor],dirtyVersions=dirtyAttributes.map(attribute=>attribute.version),dirtyRanges=dirtyAttributes.map(attribute=>structuredClone(attribute.updateRanges));
    await render({points:props.points.map(point=>({...point}))});assert.deepEqual(dirtyAttributes.map(attribute=>attribute.version),dirtyVersions);assert.deepEqual(dirtyAttributes.map(attribute=>attribute.updateRanges),dirtyRanges,'unchanged source object replacements retain pending dirty ranges');
    await render({points:props.points.map(point=>({...point,base:'T'}))});assert.deepEqual(letters.geometry.attributes.glyph.updateRanges,[{start:0,count:4}]);assert.deepEqual(letters.geometry.attributes.letterColor.updateRanges,[{start:0,count:12}]);assert.deepEqual(bonds.instanceColor.updateRanges,[{start:0,count:12}]);
    // A real geometry change must still rebuild every transform and pick bound.
    await render({geometryPoints:undefined});
    const geometryBounds=calls.bounds,geometryMatrix=calls.matrix;
    await render({points:props.points.map(point=>({...point,x:point.x+2,a:[point.a[0]+2,...point.a.slice(1)],b:[point.b[0]+2,...point.b.slice(1)],base:'C'})),radialScale:2});
    assert.equal(calls.bounds,geometryBounds+4);assert.ok(calls.matrix>geometryMatrix);
    assert.equal(letters.geometry.attributes.glyph.getX(0),'ACGTRYSWKMBDHVN'.indexOf(complement('C')));
    const pickTransform=new THREE.Matrix4();picks.getMatrixAt(0,pickTransform);assert.equal(pickTransform.elements[12],1);
    await act(async()=>root.render(null));await render({});
    for(const mesh of meshes()){assert.equal(mesh.count,4);assert.ok(mesh.boundingSphere?.radius>0);}
    assert.notEqual(meshes()[1],bonds);
  }finally{await act(async()=>root.unmount());if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;}
});
