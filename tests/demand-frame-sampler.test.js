import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemandFrameSampler} from '../shared/demand-frame-sampler.js';
import {initialRenderLoad,observeRenderLoad} from '../shared/adaptive-presentation.js';
import {addAfterEffect,advance} from '@react-three/fiber';

function fixture(){
  const callbacks=new Set(),root={frameloop:'demand',internal:{active:true,frames:0}};
  let hidden=false;
  const options={readRoot:()=>root,isHidden:()=>hidden,subscribeAfter:fn=>{callbacks.add(fn);return()=>callbacks.delete(fn);}};
  return {root,callbacks,create:()=>createDemandFrameSampler(options),hide:value=>{hidden=value;},after:()=>{for(const callback of [...callbacks])callback();}};
}

test('active input after repeated 200ms demand-idle gaps never downshifts quality',()=>{
  const f=fixture(),sampler=f.create();let load=initialRenderLoad();
  for(let now=0;now<30000;now+=200){
    const frameMs=sampler.frame(now,{active:true});
    assert.equal(frameMs,null);
    if(frameMs!==null)load=observeRenderLoad(load,{now,frameMs,active:true});
    f.root.internal.frames=0;f.after();
  }
  assert.equal(load.tier,'full');assert.deepEqual(load.samples,[]);sampler.dispose();
});

test('consecutive slow frames retain load, including requests by later useFrame subscribers',()=>{
  const f=fixture(),sampler=f.create();let load=initialRenderLoad();
  for(let index=0;index<=60;index++){
    const now=index*40,frameMs=sampler.frame(now);
    if(index)assert.equal(frameMs,40);else assert.equal(frameMs,null);
    if(frameMs!==null)load=observeRenderLoad(load,{now,frameMs,active:true});
    // Fiber's later subscriber invalidates (sets2), then renderer decrements1.
    f.root.internal.frames=2;f.root.internal.frames--;f.after();
  }
  assert.equal(load.tier,'balanced');
  assert.equal(sampler.frame(3900),1500,'genuinely slow scheduled frame is not discarded by a time cutoff');
  sampler.dispose();
});

test('another canvas keeping the global loop alive does not keep this root continuous',()=>{
  const f=fixture(),sampler=f.create();
  assert.equal(sampler.frame(0),null);f.root.internal.frames=1;f.after();
  // Global after-effect fires for a different root; ours has not rendered.
  f.after();
  assert.equal(sampler.frame(200),null);
  f.root.internal.frames=0;f.after();assert.equal(sampler.frame(400),null);
  sampler.dispose();
});

test('hidden, inactive, context reset, stopped and never loops restart without gap samples',()=>{
  const f=fixture(),sampler=f.create();
  const continueAt=now=>{sampler.frame(now);f.root.internal.frames=1;f.after();};
  continueAt(0);f.hide(true);f.after();f.hide(false);assert.equal(sampler.frame(200),null);
  continueAt(300);assert.equal(sampler.frame(500,{active:false}),null);f.after();assert.equal(sampler.frame(700),null);
  continueAt(800);sampler.reset();assert.equal(sampler.frame(1000),null);
  continueAt(1100);f.root.internal.active=false;f.after();f.root.internal.active=true;assert.equal(sampler.frame(1300),null);
  continueAt(1400);f.root.frameloop='never';f.after();f.root.frameloop='demand';assert.equal(sampler.frame(1600),null);
  sampler.dispose();
});

test('always loops work, duplicate frame callbacks do not fabricate continuity, disposal is bounded',()=>{
  const f=fixture(),sampler=f.create();f.root.frameloop='always';
  assert.equal(sampler.frame(0),null);f.after();assert.equal(sampler.frame(40),40);
  assert.equal(sampler.frame(41),null);
  f.after();sampler.dispose();sampler.dispose();assert.equal(f.callbacks.size,0);
  assert.equal(sampler.frame(200),null);f.after();
  const replacement=f.create();assert.equal(replacement.frame(400),null);replacement.dispose();assert.equal(f.callbacks.size,0);
});

test('installed Fiber after-effects observe post-subscriber post-decrement frames per root',()=>{
  let now=0,requestNext=true;const samples=[];
  const root={frameloop:'demand',clock:{getDelta:()=>.04},gl:{render(){}},scene:{},camera:{},internal:{active:true,priority:0,frames:1,subscribers:[]}};
  const sampler=createDemandFrameSampler({readRoot:()=>root,subscribeAfter:addAfterEffect});
  root.internal.subscribers=[
    {store:{getState:()=>root},ref:{current:()=>samples.push(sampler.frame(now))}},
    // A later subscriber requests one continuation. In Fiber's live loop,
    // invalidate called from useFrame sets2 before update decrements it to1.
    {store:{getState:()=>root},ref:{current:()=>{if(requestNext)root.internal.frames=2;}}},
  ];
  try{
    advance(now,true,root);assert.equal(root.internal.frames,1);
    now=40;advance(now,true,root);assert.deepEqual(samples,[null,40]);
    requestNext=false;now=80;advance(now,true,root);assert.equal(root.internal.frames,0);
    now=280;root.internal.frames=1;advance(now,true,root);assert.equal(samples.at(-1),null);
    requestNext=true;now=320;advance(now,true,root);
    const other={...root,internal:{...root.internal,subscribers:[],frames:1}};
    advance(360,true,other); // global after-effect runs, this root does not
    now=520;advance(now,true,root);assert.equal(samples.at(-1),null);
  }finally{sampler.dispose();}
});
