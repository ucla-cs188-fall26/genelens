import {declaredSourceVersion} from '../shared/local-layer-state.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useRef,useCallback,useLayoutEffect,useMemo} from 'react';
import {createRoot,extend} from '@react-three/fiber';
import * as THREE from 'three';
import {automaticGateCurrent,AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
extend(THREE);
const source=await readFile(new URL('../src/GenomeScene.jsx',import.meta.url),'utf8'),start=source.indexOf('  const hoverTimer=useRef();'),end=source.indexOf('  const level =',start);assert.ok(start>=0&&end>start);
const run=Function('useMemo','declaredSourceVersion','props','useRef','useCallback','useLayoutEffect','automaticGateCurrent','AUTOMATIC_PRESENTATION_GATE','setTimeout','clearTimeout',source.slice(start,end)+'\nreturn delayedHover;');

test('mounted actual hover owner retires queued and retained callbacks across document/user/locus/revision/replay transitions',{timeout:30000},async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:800,height:600,style:{},addEventListener(){},removeEventListener(){}},root=createRoot(canvas),timers=new Map(),calls=[];let serial=0,hover,unmounted=false;
 const props={view:{center:10,span:20},workspaceId:'A',userId:'u',isLive:true,state:{genome:'hg38',chrom:'chr1',start:1000,sequenceRevision:{id:'r1'}},onHover:value=>calls.push(value)};
 function Harness({value}){hover=run(useMemo,declaredSourceVersion,value,useRef,useCallback,useLayoutEffect,automaticGateCurrent,AUTOMATIC_PRESENTATION_GATE,(callback,ms)=>{assert.equal(ms,300);const id=++serial;timers.set(id,()=>{timers.delete(id);callback();});return id;},id=>timers.delete(id));return null;}
 const render=()=>act(async()=>root.render(React.createElement(Harness,{value:{...props,state:{...props.state}}})));
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:800,height:600,top:0,left:0},frameloop:'never',dpr:1});await render();
  for(const transition of ['workspace','user','assembly','chromosome','start','revision','replay']){
   const old={id:'old-'+transition},retained=hover;hover(old);const queued=timers.get(serial);assert.ok(queued);
   if(transition==='workspace')props.workspaceId='B';if(transition==='user')props.userId='v';if(transition==='assembly')props.state.genome='hg19';if(transition==='chromosome')props.state.chrom='chr2';if(transition==='start')props.state.start=2000;if(transition==='revision')props.state.sequenceRevision={id:'r2'};if(transition==='replay')props.isLive=false;
   await render();const count=calls.length;queued();retained({id:'retained-'+transition});assert.equal(calls.length,count);assert.equal(timers.size,0,'transition cancels physical timer');assert.equal(calls.at(-1),null,'old visible hover retired');
   const current={id:'current-'+transition};hover(current);timers.get(serial)();assert.equal(calls.at(-1),current);
  }
  hover({id:'pre-ABA'});const beforeABA=timers.get(serial);props.workspaceId='A';await render();props.workspaceId='B';await render();const count=calls.length;beforeABA();assert.equal(calls.length,count,'same owner key returning later does not revive old lifetime');
  hover({id:'unmounted'});const afterUnmount=timers.get(serial),retainedUnmount=hover;await act(async()=>root.unmount());unmounted=true;afterUnmount();retainedUnmount({id:'late-unmounted'});assert.equal(timers.size,0);assert.equal(calls.some(value=>value?.id==='unmounted'||value?.id==='late-unmounted'),false);
 }finally{if(!unmounted)await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});

test('mounted actual hover keeps current delay/gate and rejects superseded same-owner timers',{timeout:30000},async()=>{
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const canvas={width:800,height:600,style:{},addEventListener(){},removeEventListener(){}},root=createRoot(canvas),calls=[],timers=new Map();let serial=0,hover,current=true;
 function Harness(){hover=run(useMemo,declaredSourceVersion,{view:{center:10,span:20},workspaceId:'A',userId:'u',isLive:true,state:{genome:'custom',chrom:'local',start:0,sequenceRevision:{id:'r'}},onHover:value=>calls.push(value)},useRef,useCallback,useLayoutEffect,automaticGateCurrent,AUTOMATIC_PRESENTATION_GATE,(callback,ms)=>{assert.equal(ms,300);timers.set(++serial,callback);return serial;},id=>timers.delete(id));return null;}
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:800,height:600,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));calls.length=0;hover({id:'old'});const old=timers.get(serial),fresh={id:'fresh'};hover(fresh);old();assert.deepEqual(calls,[]);timers.get(serial)();assert.deepEqual(calls,[fresh]);hover({id:'automatic',[AUTOMATIC_PRESENTATION_GATE]:{isCurrent:()=>current}});current=false;timers.get(serial)();assert.deepEqual(calls,[fresh]);hover(null);assert.deepEqual(calls,[fresh,null]);}finally{await act(async()=>root.unmount());if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}
});
