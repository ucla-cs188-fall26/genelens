import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {genomeSearchPopupPlacement,useGenomeSearchPopup} from '../src/use-genome-search-popup.js';

test('measured popup chooses available side and clamps width/height to observed offset viewport',()=>{
 for(const [anchor,viewport]of [
  [{left:70,right:382,top:8,bottom:52},{left:0,top:0,width:390,height:240}],
  [{left:8,right:312,top:8,bottom:52},{left:0,top:0,width:320,height:200}],
  [{left:8,right:312,top:170,bottom:198},{left:0,top:0,width:320,height:200}],
  [{left:8,right:382,top:8,bottom:52},{left:15,top:60,width:290,height:140}],
  [{left:8,right:382,top:800,bottom:844},{left:15,top:60,width:290,height:140}],
 ]){const result=genomeSearchPopupPlacement(anchor,viewport,1600);assert.ok(result.width>0&&result.maxHeight>0);assert.ok(result.left>=viewport.left+8&&result.left+result.width<=viewport.left+viewport.width-8);assert.ok(result.top>=viewport.top+8&&result.top+result.maxHeight<=viewport.top+viewport.height-8);assert.ok(result.maxHeight<=440);}
 assert.equal(genomeSearchPopupPlacement({left:8,right:312,top:170,bottom:198},{left:0,top:0,width:320,height:200},1600).top,8,'anchor near bottom opens above');
 assert.equal(genomeSearchPopupPlacement({left:8,right:312,top:8,bottom:52},{left:0,top:0,width:320,height:900},50).maxHeight,50,'short results keep natural height');
 assert.equal(genomeSearchPopupPlacement(null,{left:0,top:0,width:320,height:200},50),null);
});

test('actual popup hook responds to visible-viewport resize/scroll, ignores list scrolling and retires old observers',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const events=()=>{const listeners=new Map();return {listeners,addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(callback);},removeEventListener(type,callback){listeners.get(type)?.delete(callback);},emit(type,target){for(const callback of [...listeners.get(type)||[]])callback({target});}};};
 const visual={...events(),width:390,height:240,offsetLeft:0,offsetTop:0},observers=[],view={...events(),innerWidth:1440,innerHeight:900,visualViewport:visual,ResizeObserver:class{constructor(callback){this.callback=callback;this.observed=[];observers.push(this);}observe(node){this.observed.push(node);}disconnect(){this.disconnected=true;}}};
 let measures=0,renders=0,style,matches=[{}];const anchor={isConnected:true,clientTop:1,clientLeft:1,ownerDocument:{defaultView:view},getBoundingClientRect(){measures++;return {left:70,right:382,top:8,bottom:52};}},list={isConnected:true,scrollHeight:1600,offsetHeight:442,clientHeight:440,contains:node=>node===list};
 function Probe(){assert.ok(++renders<30,'new fixture must terminate a render loop before runaway work');const anchorRef=useRef(anchor),listRef=useRef(list);style=useGenomeSearchPopup(anchorRef,listRef,matches);return null;}
 const canvas={width:10,height:10},root=createRoot(canvas);let mounted=true;
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe)));
  assert.equal(style.maxHeight,176);assert.equal(style.width,312);assert.equal(style.boxSizing,'border-box');assert.equal(style.right,'auto');
  const before=measures;await act(async()=>view.emit('scroll',list));assert.equal(measures,before,'list-owned scroll does not remeasure/rebuild popup');
  visual.width=320;visual.height=200;await act(async()=>visual.emit('resize',visual));assert.equal(style.width,304);assert.equal(style.maxHeight,136);
  visual.offsetLeft=15;visual.offsetTop=60;visual.width=290;visual.height=140;await act(async()=>visual.emit('scroll',visual));assert.equal(style.width,274);assert.ok(style.top+8+1>=68,'observed viewport offset is respected without document scrolling');
  const retired=observers[0].callback;matches=[];await act(async()=>root.render(React.createElement(Probe)));assert.equal(observers[0].disconnected,true);const oldStyle=style,count=measures;await act(async()=>retired());assert.equal(style,oldStyle);assert.equal(measures,count);assert.equal(visual.listeners.get('resize').size,0);assert.equal(view.listeners.get('scroll').size,0);
  await act(async()=>root.unmount());mounted=false;await act(async()=>retired());assert.equal(measures,count);
 }finally{if(mounted)await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
