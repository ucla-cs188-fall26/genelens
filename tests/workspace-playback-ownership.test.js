import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import {createRoot} from '@react-three/fiber';
import {gestureView} from '../shared/model.js';

const source=await readFile(new URL('../src/use-workspace-playback.js',import.meta.url),'utf8');
const body=source.slice(source.indexOf('export function useWorkspacePlayback')).replace('export ','');
const invoke=new Function('input','useEffect','useLayoutEffect','useMemo','useRef','gestureView','setTimeout','clearTimeout','requestAnimationFrame','cancelAnimationFrame','performance',body+';return useWorkspacePlayback(input);');
async function fixture(){
 const previous=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const canvas={width:20,height:20},root=createRoot(canvas),timers=new Map(),frames=new Map(),writes=[];let serial=0,now=0,props;
 const events=[{id:'before',type:'selection',time:0,payload:{}},{id:'view',type:'view',time:1000,payload:{samples:[{time:0,center:10,span:100,rotation:0},{time:1000,center:20,span:50,rotation:0}]}}];
 const canonical={workspaceId:'A',userId:'u',historyIndex:1},playTimer={current:null},replayClock={current:{index:-1,elapsed:0}};
 const defaults={playing:true,work:{id:'A',events},userId:'u',historyIndex:1,speed:1,state:{view:{center:0,span:200,rotation:0}},playTimer,replayClock,readPlaybackOwner:()=>canonical,setPlaying:value=>{writes.push(['playing',value]);},setReplayView:value=>{writes.push(['view',value]);},setHistoryIndex:value=>{writes.push(['history',value]);}};
 const schedule=(map,callback,ms)=>{const id=++serial;map.set(id,{callback,ms});return id;};
 function Probe({value}){invoke(value,useEffect,useLayoutEffect,useMemo,useRef,gestureView,(fn,ms)=>schedule(timers,fn,ms),id=>timers.delete(id),fn=>schedule(frames,fn),id=>frames.delete(id),{now:()=>now});useLayoutEffect(()=>{value.beforePassive?.();},[value]);return null;}
 await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 async function render(next={}){props={...defaults,...props,...next};await act(async()=>root.render(React.createElement(Probe,{value:props})));}
 return {render,canonical,timers,frames,writes,playTimer,replayClock,events,clock:value=>{now=value;},async close(){try{await act(async()=>root.unmount());}finally{if(previous===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=previous;}}};
}

test('current playback animates and advances once, with unchanged timing and same-owner resume',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render();assert.equal(f.timers.size,1);assert.equal(f.timers.get(f.playTimer.current).ms,1000);f.clock(500);
  const frame=[...f.frames.values()][0].callback;await act(async()=>frame());const view=f.writes.at(-1);assert.equal(view[0],'view');assert.equal(view[1].center,15);assert.equal(view[1].span,75);
  await f.render({playing:false});assert.equal(f.replayClock.current.elapsed,500);
  await f.render({playing:true});assert.equal(f.timers.get(f.playTimer.current).ms,500);const timer=f.timers.get(f.playTimer.current).callback;
  const retainedFrame=[...f.frames.values()].at(-1).callback;
  await act(async()=>{timer();timer();});assert.deepEqual(f.writes.filter(item=>item[0]==='history'),[['history',2]]);assert.equal(f.playTimer.current,null);
  const writes=f.writes.length,frames=f.frames.size;await act(async()=>retainedFrame());assert.equal(f.writes.length,writes,'Completed timer retires RAF before any React render');assert.equal(f.frames.size,frames);
 }finally{await f.close();}
});

test('retained canceled timer and RAF cannot publish after pause, Return live, owner switch or ABA',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render();
  for(const transition of ['pause','return-live','workspace','actor','history-ABA']){
   const timer=f.timers.get(f.playTimer.current).callback,frame=[...f.frames.values()].at(-1).callback;
   if(transition==='pause')await f.render({playing:false});
   if(transition==='return-live'){f.canonical.historyIndex=null;await f.render({playing:false,historyIndex:null});}
   if(transition==='workspace'){f.canonical.workspaceId='B';await f.render({work:{id:'B',events:f.events}});}
   if(transition==='actor'){f.canonical.userId='v';await f.render({userId:'v'});}
   if(transition==='history-ABA'){f.canonical.historyIndex=0;await f.render({historyIndex:0});f.canonical.historyIndex=1;await f.render({historyIndex:1});}
   const count=f.writes.length,currentTimer=f.playTimer.current,currentFrames=f.frames.size;
   await act(async()=>{timer();frame();});assert.equal(f.writes.length,count,transition);assert.equal(f.playTimer.current,currentTimer,transition+' cannot clear successor timer');assert.equal(f.frames.size,currentFrames,transition+' cannot schedule RAF');
   f.canonical.workspaceId='A';f.canonical.userId='u';f.canonical.historyIndex=1;await f.render({playing:true,work:{id:'A',events:f.events},userId:'u',historyIndex:1});
  }
 }finally{await f.close();}
});

test('canonical reader fences callbacks before render; equal-length destination resets replay clock',{timeout:10000},async()=>{
 const f=await fixture();try{
  await f.render();const timer=f.timers.get(f.playTimer.current).callback,frame=[...f.frames.values()][0].callback;f.canonical.userId='other';const count=f.writes.length;
  await act(async()=>{timer();frame();});assert.equal(f.writes.length,count);
  f.canonical.userId='u';f.clock(700);await f.render({playing:false});assert.equal(f.replayClock.current.elapsed,700);
  f.canonical.workspaceId='B';await f.render({playing:true,work:{id:'B',events:[...f.events]}});assert.equal(f.timers.get(f.playTimer.current).ms,1000);assert.equal(f.replayClock.current.elapsed,0);
  const current=f.timers.get(f.playTimer.current).callback;await act(async()=>current());assert.deepEqual(f.writes.filter(item=>item[0]==='history'),[['history',2]]);
 }finally{await f.close();}
});

test('committed pause fences retained callbacks before passive cleanup and unmount retires them',{timeout:10000},async()=>{
 const f=await fixture();let closed=false;try{
  await f.render();const timer=f.timers.get(f.playTimer.current).callback,frame=[...f.frames.values()][0].callback,count=f.writes.length;
  let probed=false;await f.render({playing:false,beforePassive:()=>{probed=true;timer();frame();assert.equal(f.writes.length,count,'Layout retirement must already fence callbacks before passive cleanup');}});assert.equal(probed,true);
  await f.render({playing:true,beforePassive:undefined});const lateTimer=f.timers.get(f.playTimer.current).callback,lateFrame=[...f.frames.values()].at(-1).callback;
  await f.close();closed=true;const after=f.writes.length;lateTimer();lateFrame();assert.equal(f.writes.length,after);
 }finally{if(!closed)await f.close();}
});

test('App supplies canonical actor/history reader and stops playback before explicit workspace handoff',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/useWorkspacePlayback\(\{[^\n]*userId:user\?\.id[^\n]*readPlaybackOwner:/);
 assert.match(app,/readPlaybackOwner:\(\)=>\(\{workspaceId:workRef.current\?\.id,userId:statusIdentity.current\?\.userId,historyIndex:committedDraftAcceptance.current\?\.historyIndex\}\)/);
 const start=app.indexOf('async function changeWorkspace('),end=app.indexOf('  async function share(',start),handoff=app.slice(start,end);
 assert.ok(start>=0&&end>start);assert.ok(handoff.indexOf('setPlaying(false)')<handoff.indexOf('const generation=++loadGeneration.current'));assert.ok(handoff.indexOf('setPlaying(false)')>=0);
});
