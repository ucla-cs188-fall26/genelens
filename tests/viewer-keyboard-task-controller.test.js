import test from 'node:test';
import assert from 'node:assert/strict';
import {createViewerKeyboardController} from '../src/viewer-keyboard-controller.js';
async function fixture(run){
 const original=globalThis.scheduler,tasks=[],frames=new Map(),listeners=new Map(),applied=[];let next=0,context={owner:{},enabled:true,view:{center:500,span:200},bounds:{start:0,end:1000},readProjection:()=>[{coordinate:400,x:-1,y:0},{coordinate:600,x:1,y:0}]};
 globalThis.scheduler={postTask(callback,options){tasks.push(callback);return Promise.resolve();}};
 const element={ownerDocument:{},closest:()=>null,addEventListener:(name,callback)=>listeners.set(name,callback),removeEventListener:(name,callback)=>{if(listeners.get(name)===callback)listeners.delete(name);}};element.ownerDocument.activeElement=element;
 const controller=createViewerKeyboardController({element,readContext:()=>context,applyView:view=>{applied.push(view);context={...context,view};},scheduleFrame:callback=>{frames.set(++next,callback);return next;},cancelFrame:id=>frames.delete(id)}),key=(name='ArrowRight',repeat=false)=>listeners.get('keydown')({key:name,repeat,target:element,composedPath:()=>[element],preventDefault(){}}),frame=()=>{const ready=[...frames];for(const [id,callback]of ready)if(frames.delete(id))callback();};
 try{await run({controller,tasks,frames,listeners,applied,key,frame,get context(){return context;},setContext:value=>{context=value;}});}finally{controller.dispose();if(original===undefined)delete globalThis.scheduler;else globalThis.scheduler=original;}
}
test('native task batches all original key steps and frame-gates repeat bursts without synchronous key work',()=>fixture(async f=>{
 f.key();f.key();f.key();assert.equal(f.tasks.length,1);assert.equal(f.applied.length,0);f.tasks[0]();assert.deepEqual(f.applied.map(view=>view.center),[560]);
 for(let i=0;i<4;i++)f.key('ArrowRight',true);assert.equal(f.tasks.length,1);assert.equal(f.frames.size,1);f.frame();assert.equal(f.tasks.length,2);f.tasks[1]();assert.deepEqual(f.applied.map(view=>view.center),[560,640]);f.tasks[0]();assert.equal(f.applied.length,2);f.listeners.get('keyup')({key:'ArrowRight'});f.frame();assert.equal(f.tasks.length,2);
}));
for(const change of ['owner','modal','view','projection','blur','keyup','dispose'])test('native pending task retains original cancellation guard '+change,()=>fixture(async f=>{
 f.key('ArrowRight',true);const old=f.tasks[0];if(change==='owner')f.setContext({...f.context,owner:{}});if(change==='modal')f.setContext({...f.context,modal:true});if(change==='view')f.setContext({...f.context,view:{center:501,span:200}});if(change==='projection')f.setContext({...f.context,readProjection:()=>[{coordinate:400,x:1,y:0},{coordinate:600,x:-1,y:0}]});if(change==='blur')f.listeners.get('blur')();if(change==='keyup')f.listeners.get('keyup')({key:'ArrowRight'});if(change==='dispose')f.controller.dispose();old();assert.equal(f.applied.length,0);
}));
test('old canceled task cannot consume a future owner task; all bounds still clamp original intent',()=>fixture(async f=>{
 f.key();const old=f.tasks[0];f.controller.cancel();f.setContext({...f.context,owner:{},view:{center:880,span:200}});f.key();old();assert.equal(f.applied.length,0);f.tasks[1]();assert.equal(f.applied[0].center,900);f.frame();f.key();assert.equal(f.tasks.length,2,'clamped noop creates no task');
}));
