import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import React,{act,createContext,useContext,useLayoutEffect,useRef} from 'react';
import {createRoot,extend,useThree} from '@react-three/fiber';
import {transform} from 'esbuild';
import * as THREE from 'three';
import {transcriptDisplaySegments,transcriptSourceIdentity} from '../shared/transcript-display.js';

const require=createRequire(import.meta.url);extend(THREE);
let fixtureSerial=0;
const content=value=>Array.isArray(value)?value.map(content).join(''):React.isValidElement(value)?content(value.props.children):value==null?'':String(value);
const genes=['A','B'].map((suffix,index)=>({id:`record-${suffix}`,name:'SIMULATED shared gene',start:100,end:614,strand:'-',transcriptSource:{track:`track-${suffix}`,source:'SIMULATED',sourceVersion:`version-${index+1}`},details:{transcriptModel:{id:`TX-${suffix}`,status:'noncoding',strand:'-',exons:Array.from({length:129},(_,i)=>({start:100+i*4,end:102+i*4}))}}}));

// Real component hooks, chooser and THREE geometry. Only Html/native DOM are
// controlled hosts with declared intrinsic dimensions. Native browser overlap,
// contrast, GPU, event trust and performance are NOT established by this test.
async function fixture(){
 const hosts=new Set(),Anchor=createContext(null),key='__transcriptMountedFixture'+(++fixtureSerial),previous=globalThis[key],compiled=new Map();
 function Html({children,position=[0,0,0]}){const anchor=useRef();return React.createElement('group',{ref:anchor,position},React.createElement(Anchor.Provider,{value:anchor},children));}
 function Host({tag,...props}){const anchor=useContext(Anchor),{camera,size}=useThree(),holder=useRef(null);if(!holder.current)holder.current={};const node=holder.current;Object.assign(node,{tag,props,anchor,camera,size});useLayoutEffect(()=>{hosts.add(node);return()=>hosts.delete(node);},[]);return React.createElement(React.Fragment,null,...React.Children.toArray(props.children).filter(React.isValidElement));}
 const dom=new Set(['button','label','select','option','span','details','summary','p','div','strong','small']);
 const native=(type,props,...children)=>dom.has(type)?React.createElement(Host,{...props,tag:type},...children):React.createElement(type,props,...children);
 globalThis[key]={Html,native};
 async function compile(url){if(compiled.has(url.href))return compiled.get(url.href);const promise=(async()=>{let source=await readFile(url,'utf8');source=source.replace("import {Html} from './ScenePresentationContext.jsx';",`const Html=globalThis[${JSON.stringify(key)}].Html;`);for(const [whole,binding,,specifier]of [...source.matchAll(/^import (.+?) from (['"])([^'"]+)\2;/gm)]){const target=specifier.startsWith('.')?new URL(specifier,url):null,href=target?.pathname.endsWith('.jsx')?await compile(target):target?.href??pathToFileURL(require.resolve(specifier)).href;source=source.replace(whole,`import ${binding} from ${JSON.stringify(href)};`);}source+=`\nconst native=globalThis[${JSON.stringify(key)}].native;`;return 'data:text/javascript;base64,'+Buffer.from((await transform(source,{loader:'jsx',format:'esm',jsxFactory:'native',jsxFragment:'React.Fragment'})).code).toString('base64');})();compiled.set(url.href,promise);return promise;}
 let root,scene;
 try{const module=await import(await compile(new URL('../src/SceneTranscriptRenderers.jsx',import.meta.url))),canvas={width:1440,height:870};root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},camera:{position:[0,0,21],fov:36},size:{width:1440,height:870,top:0,left:0},frameloop:'never',dpr:1,onCreated:state=>{scene=state.scene;}});
  const render=async(props={})=>act(async()=>root.render(React.createElement(React.Fragment,null,...genes.map((gene,index)=>React.createElement(module.GeneSpanMarker,{key:transcriptSourceIdentity(gene),gene,index,min:100,max:900,center:500,span:800,onSelect(){},onHover(){},...props})))));
  return {render,get scene(){return scene;},nodes:()=>[...hosts].map(node=>({...node,text:content(node.props.children)})),rect:node=>{scene.updateMatrixWorld(true);const point=node.anchor.current.getWorldPosition(new THREE.Vector3()).project(node.camera),width=node.tag==='button'?Math.max(120,node.props.style?.fontSize?480:120):580,height=28;return {left:(point.x+1)*node.size.width/2-width/2,top:(1-point.y)*node.size.height/2-height/2,width,height};},close:async()=>{await act(async()=>root.unmount());if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;}};
 }catch(error){if(root)await act(async()=>root.unmount());if(previous===undefined)delete globalThis[key];else globalThis[key]=previous;throw error;}
}

test('actual two-model context preserves geometry and all parts without overlapping independent controls',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const before=structuredClone(genes),f=await fixture();
 try{await f.render();const meshes=[];f.scene.traverse(node=>{if(node.isInstancedMesh)meshes.push(node);});assert.equal(meshes.reduce((total,mesh)=>total+mesh.count,0),256);
  const nodes=f.nodes(),headers=nodes.filter(node=>node.tag==='button'&&/SIMULATED shared gene.*TX-[AB]/.test(node.text)),parts=nodes.filter(node=>node.tag==='label'&&/129 transcript parts/.test(node.text));assert.equal(headers.length,2);assert.equal(parts.length,2);for(const suffix of ['A','B'])assert.ok(headers.some(node=>node.text.includes(`TX-${suffix}`)));assert.deepEqual(genes,before);
  const controls=[...headers,...parts];for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){const a=f.rect(controls[i]),b=f.rect(controls[j]);assert.equal(a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top,false,`Independent transcript controls ${i}/${j} overlap at declared intrinsic size`);}
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});

test('actual transcript chooser retains second-page 29 parts and original source on ordinary and Ctrl inspection',async()=>{
 const old=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const selected=[],f=await fixture();
 try{await f.render({onSelect:(record,options)=>selected.push({record,options})});const expected=transcriptDisplaySegments(genes[0]);assert.equal(expected.length,129);let nodes=f.nodes(),next=nodes.filter(node=>node.props['aria-label']==='Next overflow records')[0];assert.ok(next);await act(async()=>{next.props.onClick();});nodes=f.nodes();const options=nodes.filter(node=>node.tag==='option'&&node.props.value!==''&&Number(node.props.value)>=100);assert.equal(options.length,29);assert.equal(options.at(-1).props.value,128);
  const select=nodes.filter(node=>node.tag==='select')[0];for(const ctrlKey of [false,true]){select.props.onKeyDown({key:'End',ctrlKey});select.props.onChange({target:{value:'128'}});}assert.equal(selected.length,2);for(const item of selected){assert.equal(item.record.id,expected[128].id);assert.equal(item.record.sourceRecordKey,transcriptSourceIdentity(genes[0]));assert.deepEqual([item.record.start,item.record.end],[expected[128].start,expected[128].end]);assert.equal(item.record.strand,'-');assert.deepEqual(item.record.transcriptSource,genes[0].transcriptSource);}assert.deepEqual(selected.map(item=>item.options),[{zoom:false},{zoom:true}]);
 }finally{await f.close();if(old===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=old;}
});
