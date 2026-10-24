import test from 'node:test';
import assert from 'node:assert/strict';
import {createOrdinarySurfaceFocus} from '../src/ordinary-surface-focus.js';
import {modalFocusOwner} from '../src/modal-focus-owner.js';

function fixture(){
 const listeners=new Map(),tasks=new Map(),delivered=[],focused=[];let serial=0,current=true,modal=false;
 const doc={activeElement:null,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);},querySelectorAll:()=>[],defaultView:{getComputedStyle:node=>({visibility:node.visibility||'visible'})}};
 function node(properties={}){return {isConnected:true,disabled:false,hidden:false,tabIndex:0,...properties,contains(target){for(let item=target;item;item=item.parent)if(item===this)return true;return false;},closest(selector){for(let item=this;item;item=item.parent){if(selector.includes('[role=')&&item.modal)return item;if(selector.includes('[hidden]')&&(item.hidden||item.inert))return item;}return null;},getClientRects(){return this.isConnected&&!this.hidden?[{}]:[];},matches(){return this.disabled;},hasAttribute:name=>name==='data-workspace-modal',querySelectorAll:()=>[],focus(){doc.activeElement=this;focused.push(this);for(const fn of [...(listeners.get('focusin')||[])])fn({target:this});}};}
 const root=node(),surface=node({parent:root}),opener=node({parent:root}),inside=node({parent:surface}),selected=node({parent:root}),menu=node({parent:root}),outside=node();root.querySelectorAll=()=>[selected,menu];doc.body=node();opener.focus();
 const schedule=fn=>{tasks.set(++serial,fn);delivered.push(fn);return serial;},cancel=id=>tasks.delete(id),controller=createOrdinarySurfaceFocus({document:doc,isCurrent:()=>current,mayRestore:()=>!modal,readRoot:()=>root,readSurface:()=>surface,schedule,cancel});
 const flush=()=>{const jobs=[...tasks.values()];tasks.clear();for(const fn of jobs)fn();};
 return {doc,root,surface,opener,inside,selected,menu,outside,node,controller,focused,flush,tasks,delivered,schedule,cancel,setCurrent:value=>{current=value;},setModal:value=>{modal=value;},listeners};
}
test('opening never steals focus; intentional close returns only after scheduled commit to captured visible native invoker',()=>{
 const f=fixture();f.controller.capture('tool');assert.equal(f.focused.length,1);f.inside.focus();f.controller.restore('tool');assert.equal(f.doc.activeElement,f.inside);f.surface.hidden=true;f.flush();assert.equal(f.doc.activeElement,f.opener);f.controller.dispose();assert.equal(f.listeners.get('focusin').size,0);
});
test('hidden/inert/disconnected foreign-root invokers cannot receive focus; current selected locus is scoped fallback',()=>{
 for(const change of [f=>{f.opener.hidden=true;},f=>{f.opener.inert=true;},f=>{f.opener.isConnected=false;},f=>{f.opener.parent=null;}]){const f=fixture();f.controller.capture('tool');change(f);f.inside.focus();f.controller.restore('tool');f.surface.hidden=true;f.flush();assert.equal(f.doc.activeElement,f.selected);f.controller.dispose();}
});
test('new user focus, new modal, owner revocation and unmount defeat retained return callbacks',()=>{
 for(const reason of ['focus','modal','owner','dispose']){const f=fixture();f.controller.capture('tool');f.inside.focus();f.controller.restore('tool');const callback=f.delivered.at(-1);if(reason==='focus')f.outside.focus();if(reason==='modal')f.setModal(true);if(reason==='owner')f.setCurrent(false);if(reason==='dispose')f.controller.dispose();callback();assert.notEqual(f.doc.activeElement,f.opener,reason);f.controller.dispose();}
});
test('Escape delivered from another current visible control does not move its focus',()=>{
 const f=fixture();f.controller.capture('tool');f.menu.focus();f.controller.restore('tool');assert.equal(f.tasks.size,0);assert.equal(f.doc.activeElement,f.menu);f.controller.dispose();
});

test('explicit native invoker is literal and does not borrow a previous active control',()=>{
 const f=fixture();f.controller.capture('context',f.menu);f.inside.focus();f.controller.restore('context');f.surface.hidden=true;f.flush();assert.ok(f.doc.activeElement===f.menu,'literal explicit invoker mismatch');f.controller.dispose();
});

test('explicit null or foreign invoker cannot revive an earlier capture',()=>{
 for(const value of ['null','foreign']){const f=fixture();f.controller.capture('context',f.opener);f.controller.capture('context',value==='null'?null:f.outside);f.inside.focus();f.controller.restore('context');f.surface.hidden=true;f.flush();assert.ok(f.doc.activeElement===f.selected,'owned fallback must replace invalid explicit invoker');f.controller.dispose();}
});
test('palette handoff reads existing modal root invoker rather than retaining disconnected query input',()=>{
 const f=fixture(),previousRAF=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=f.schedule;
 try{const modal=f.node({parent:f.root,modal:true}),close=f.node({parent:modal});modal.querySelectorAll=()=>[close];const owner=modalFocusOwner(f.doc).acquire({element:modal,preferred:close,opener:f.opener,onClose(){}});assert.equal(modalFocusOwner(f.doc).returnTarget(),f.opener);f.controller.capture('tool');owner.release();modal.isConnected=false;close.isConnected=false;f.inside.focus();f.flush();f.controller.restore('tool');f.surface.hidden=true;f.flush();assert.equal(f.doc.activeElement,f.opener);
 }finally{f.controller.dispose();if(previousRAF===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=previousRAF;}
});
