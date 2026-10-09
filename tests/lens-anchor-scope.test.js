import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useLayoutEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {useLensAnchor} from '../src/use-lens-anchor.js';

test('production lens scope ignores focus/pins but invalidates geometry and scientific identity',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas);let current;
 function Probe(props){const value=useLensAnchor(props);useLayoutEffect(()=>{current=value;});return null;}
 const props={owner:'w',state:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',sequenceRevision:{id:'r1'}},historyIndex:null,strand:'+',layout:'studio',view:{center:2,span:36,rotation:0,camera:null,dockHeight:28},range:{start:1,end:2},dockOpen:false,propertiesOpen:false,menuOpen:false,presentation:{panelWidths:{inspector:290,tools:650},shelfDensity:'compact'}};
 const render=async input=>act(async()=>root.render(React.createElement(Probe,input)));
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await render(props);
  const first=current,anchor={x:720,y:517,visible:true};first.publish(anchor);
  await render({...props,presentation:{...props.presentation,lastFocus:{label:'Close sequence lens'},pinnedCards:[{id:'pin'}],activeTools:['analysis']}});
  assert.equal(current.scope,first.scope);assert.equal(current.publish,first.publish);assert.equal(current.store.snapshot(current.scope),anchor);
  const changes=[{owner:'other'},{historyIndex:0},{strand:'-'},{layout:'immersive'},{dockOpen:true},{propertiesOpen:true},{menuOpen:true},...['genome','chrom','start','sequence','sequenceRevision'].map(key=>({state:{...props.state,[key]:({genome:'mm39',chrom:'chr2',start:1,sequence:'ACGA',sequenceRevision:{id:'r2'}})[key]}})),...['center','span','rotation','camera','dockHeight'].map(key=>({view:{...props.view,[key]:({center:3,span:72,rotation:1,camera:{position:[1,2,3]},dockHeight:35})[key]}})),{range:{start:0,end:2}},{range:{start:1,end:3}},{presentation:{...props.presentation,panelWidths:{inspector:400,tools:650}}},{presentation:{...props.presentation,panelWidths:{inspector:290,tools:700}}},{presentation:{...props.presentation,shelfDensity:'large'}}];
  for(const change of changes){await render(props);const old=current;old.publish(anchor);await render({...props,...change});assert.notEqual(current.scope,old.scope);assert.equal(current.store.snapshot(current.scope),null);assert.equal(old.publish({x:999}),false);assert.equal(current.publish(anchor),true);assert.equal(current.store.snapshot(current.scope),anchor);}
 }finally{await act(async()=>root.unmount());}
});
