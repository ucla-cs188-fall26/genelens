import test from 'node:test';
import assert from 'node:assert/strict';
import {revealNativeOffset} from '../shared/native-offset-reveal.js';

async function fixture(run){
 const keys=['document','getComputedStyle','requestAnimationFrame','cancelAnimationFrame'];
 const old=new Map(keys.map(key=>[key,{exists:Object.hasOwn(globalThis,key),value:globalThis[key]}]));
 const frames=new Map();let next=0,writes=0,reads=0,scrollTop=0;
 const outside={},node={value:'A'.repeat(1000),selectionStart:7,selectionEnd:9,selectionDirection:'forward',isConnected:true,clientLeft:0,clientTop:0,clientWidth:100,clientHeight:40,scrollHeight:1000,
  get scrollTop(){return scrollTop;},set scrollTop(value){writes++;scrollTop=value;},getBoundingClientRect(){reads++;return {left:0,top:0};},focus(){assert.fail('reveal must never focus');},setSelectionRange(){assert.fail('reveal must never move selection');}};
 globalThis.document={activeElement:outside,caretPositionFromPoint(x,y){reads++;const offset=Math.max(0,Math.min(1000,Math.floor(scrollTop/10)*10+Math.floor(y/10)*10+Math.floor(x/10)));return {offsetNode:node,offset,getClientRect:()=>({left:offset%10*10,right:offset%10*10,top:Math.floor(offset/10)*10-scrollTop,bottom:Math.floor(offset/10)*10-scrollTop+10,width:0,height:10})};}};
 globalThis.getComputedStyle=()=>({paddingLeft:'0',paddingRight:'0',paddingTop:'0',paddingBottom:'0'});
 globalThis.requestAnimationFrame=callback=>{const id=++next;frames.set(id,callback);return id;};globalThis.cancelAnimationFrame=id=>frames.delete(id);
 try{await run({node,frames,outside,get writes(){return writes;},get reads(){return reads;},flush(){const callbacks=[...frames.values()];frames.clear();callbacks.forEach(callback=>callback(0));}});}
 finally{for(const [key,value]of old){if(value.exists)globalThis[key]=value.value;else delete globalThis[key];}}
}

test('observed native target can be revealed without modifying value/focus/selection',()=>fixture(async f=>{
 const result=await revealNativeOffset(f.node,0,{isCurrent:()=>true,signal:new AbortController().signal});
 assert.equal(result.revealed,true);assert.equal(result.caret.offset,0);assert.equal(result.scrollWrites,0);
 assert.equal(document.activeElement,f.outside);assert.equal(f.node.selectionStart,7);assert.equal(f.node.selectionEnd,9);assert.equal(f.node.value.length,1000);
 assert.equal(f.frames.size,0);
}));

test('abort immediately settles pending RAF and prevents every obsolete geometry read/write',()=>fixture(async f=>{
 const controller=new AbortController();const pending=revealNativeOffset(f.node,500,{isCurrent:()=>true,signal:controller.signal});
 assert.equal(f.frames.size,1);assert.equal(f.writes,1);
 controller.abort();const result=await pending;
 assert.equal(result.revealed,false);assert.match(result.reason,/cancel|abort/i);assert.equal(f.frames.size,0);
 const reads=f.reads,writes=f.writes;f.flush();await Promise.resolve();assert.equal(f.reads,reads);assert.equal(f.writes,writes);
}));

test('already-aborted or stale owner performs no geometry work; changed native selection retires pending work',()=>fixture(async f=>{
 const controller=new AbortController();controller.abort();
 assert.equal((await revealNativeOffset(f.node,500,{isCurrent:()=>true,signal:controller.signal})).revealed,false);assert.equal(f.reads,0);assert.equal(f.writes,0);
 assert.equal((await revealNativeOffset(f.node,500,{isCurrent:()=>false,signal:new AbortController().signal})).revealed,false);assert.equal(f.reads,0);
 const pending=revealNativeOffset(f.node,500,{isCurrent:()=>true,signal:new AbortController().signal});
 f.node.selectionStart=8;const reads=f.reads,writes=f.writes;f.flush();
 assert.equal((await pending).revealed,false);assert.equal(f.reads,reads);assert.equal(f.writes,writes);assert.equal(f.frames.size,0);
}));

test('unsupported native caret is explicit failure, never guessed metrics or selection fallback',()=>fixture(async f=>{
 document.caretPositionFromPoint=()=>null;
 const result=await revealNativeOffset(f.node,500,{isCurrent:()=>true,signal:new AbortController().signal});
 assert.equal(result.revealed,false);assert.match(result.reason,/unsupported/i);assert.equal(f.writes,0);assert.equal(f.frames.size,0);
}));

test('manual native scroll during pending search cancels instead of overriding newer user viewport',()=>fixture(async f=>{
 const pending=revealNativeOffset(f.node,500,{isCurrent:()=>true,signal:new AbortController().signal});
 assert.equal(f.frames.size,1);f.node.scrollTop=123;
 const writes=f.writes,reads=f.reads;f.flush();
 const result=await pending;assert.equal(result.revealed,false);assert.match(result.reason,/scroll|viewport|native-state/i);
 assert.equal(f.writes,writes);assert.equal(f.reads,reads);assert.equal(f.node.scrollTop,123);
}));
