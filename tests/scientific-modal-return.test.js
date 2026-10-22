import test from 'node:test';
import assert from 'node:assert/strict';
import {createModalFocusOwner} from '../src/modal-focus-owner.js';
import {createScientificDestinationFocus} from '../shared/scientific-destination-focus.js';

// Real controllers; controlled DOM emits trusted-shaped synchronous focusin.
// Native browser regression separately covers the actual lazy TrainingPanel.
function fixture(){
 const listeners=new Map(),tasks=[];const doc={activeElement:null,querySelectorAll:()=>[],addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
 function node(parent=null){return {parent,isConnected:true,tabIndex:0,children:[],contains(target){for(let item=target;item;item=item.parent)if(item===this)return true;return false;},getClientRects(){return this.isConnected?[{}]:[];},closest(){return null;},matches(){return false;},hasAttribute(name){return name==='data-workspace-modal';},querySelectorAll(){return this.children;},focus(){doc.activeElement=this;for(const fn of [...(listeners.get('focusin')||[])])fn({type:'focusin',target:this,isTrusted:true});}};}
 doc.body=node();const opener=node(),dialog=node(),close=node(dialog),field=node();dialog.children=[close];opener.focus();
 const manager=createModalFocusOwner(doc,{schedule:fn=>tasks.push(fn)}),modal=manager.acquire({element:dialog,preferred:close,opener,onClose(){}}),scientific=createScientificDestinationFocus(),scope={},request={id:'models.pretrained',token:{},isCurrent:()=>true};
 scientific.begin({request,scope,panel:'training',document:doc});
 modal.release();dialog.isConnected=false;close.isConnected=false;doc.activeElement=doc.body;
 return {doc,opener,field,scientific,scope,request,flush(){while(tasks.length)tasks.shift()();}};
}
test('actual modal return does not cancel pending exact lazy scientific focus',()=>{
 const f=fixture();f.flush();assert.equal(f.doc.activeElement,f.opener,'ordinary modal return remains intact');assert.equal(f.scientific.focus(f.scope,f.request.id,f.field,null),true,'lazy task still owns its exact unconsumed arrival');assert.equal(f.doc.activeElement,f.field);
});
test('a later real focus intent to that same opener still cancels pending lazy scientific focus',()=>{
 const f=fixture();f.flush();f.opener.focus();assert.equal(f.scientific.focus(f.scope,f.request.id,f.field,null),false);assert.equal(f.doc.activeElement,f.opener);
});
