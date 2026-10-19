import test from 'node:test';
import assert from 'node:assert/strict';
import {createModalBackdropIntent} from '../src/modal-backdrop-intent.js';
function fixture(){let closed=0;const root={},inside={},handlers=createModalBackdropIntent(()=>closed++),event=(target=root,patch={})=>({pointerId:1,button:0,isPrimary:true,target,currentTarget:root,detail:1,...patch});return {root,inside,handlers,event,closed:()=>closed};}
test('modal backdrop dismisses genuine primary outside gesture once but not inside-origin layout retargeting',()=>{
 const f=fixture(),h=f.handlers;h.onPointerDownCapture(f.event(f.inside));h.onPointerUpCapture(f.event());h.onClick(f.event());assert.equal(f.closed(),0);
 h.onPointerDownCapture(f.event());h.onPointerUpCapture(f.event());h.onClick(f.event());assert.equal(f.closed(),1);h.onClick(f.event());assert.equal(f.closed(),1);
});
test('modal backdrop ignores keyboard synthetic click, cancelled/lost gesture, extra contact and mismatched release',()=>{
 for(const cancel of ['onPointerCancelCapture','onLostPointerCaptureCapture']){const f=fixture(),h=f.handlers;h.onPointerDownCapture(f.event());h[cancel](f.event());h.onPointerUpCapture(f.event());h.onClick(f.event());assert.equal(f.closed(),0);}
 const f=fixture(),h=f.handlers;h.onClick(f.event(f.root,{detail:0}));assert.equal(f.closed(),0);
 h.onPointerDownCapture(f.event());h.onPointerUpCapture(f.event(f.root,{pointerId:2}));h.onClick(f.event());assert.equal(f.closed(),0);
 h.onPointerDownCapture(f.event());h.onPointerDownCapture(f.event(f.root,{pointerId:2,isPrimary:false}));h.onPointerUpCapture(f.event());h.onClick(f.event());assert.equal(f.closed(),0);
});
test('modal backdrop supports normal touch implicit-capture release after a completed outside pointer-up',()=>{
 const f=fixture(),h=f.handlers;h.onPointerDownCapture(f.event());h.onPointerUpCapture(f.event());h.onLostPointerCaptureCapture(f.event());h.onClick(f.event());assert.equal(f.closed(),1);
});
