import test from 'node:test';
import assert from 'node:assert/strict';
import {contextMenuPosition} from '../shared/context-menu-position.js';
test('measured oversized context stays in200x200 with explicit scrollable available extent',()=>{
 assert.deepEqual(contextMenuPosition({x:180,y:180},{width:222,height:420},{width:200,height:200}),{left:8,top:8,maxWidth:184,maxHeight:184});
});
test('actual measured size, not an assumed232x280, determines edge clamp',()=>{
 assert.deepEqual(contextMenuPosition({x:490,y:290},{width:100,height:50},{width:500,height:300}),{left:392,top:242,maxWidth:484,maxHeight:284});assert.deepEqual(contextMenuPosition({x:-90,y:-80},{width:100,height:50},{width:500,height:300}),{left:8,top:8,maxWidth:484,maxHeight:284});
});
test('invalid/tiny extents produce bounded finite presentation coordinates and never mutate inputs',()=>{
 const point=Object.freeze({x:NaN,y:Infinity}),size=Object.freeze({width:Infinity,height:NaN}),viewport=Object.freeze({width:10,height:10});for(const margin of [8,-1,Infinity]){const value=contextMenuPosition(point,size,viewport,margin);assert.ok(Object.values(value).every(Number.isFinite));assert.ok(value.left>=0&&value.top>=0&&value.maxWidth>=0&&value.maxHeight>=0);}assert.deepEqual(contextMenuPosition(null,null,null),{left:0,top:0,maxWidth:0,maxHeight:0});
});
