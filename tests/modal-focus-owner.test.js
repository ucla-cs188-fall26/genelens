import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './helpers/modal-focus-fixture.js';
test('modal focus owner enters useful control, contains focus and wraps Tab including resize control',()=>{
 const f=fixture(),owner=f.acquire();assert.equal(f.doc.activeElement,f.close);
 f.opener.focus();assert.equal(f.doc.activeElement,f.close);
 f.resize.focus();const tab=f.key('Tab');owner.keydown(tab);assert.equal(tab.defaultPrevented,true);assert.equal(f.doc.activeElement,f.close);
 owner.keydown(f.key('Tab',{shiftKey:true}));assert.equal(f.doc.activeElement,f.resize);
 owner.keydown(f.key('Escape'));assert.equal(f.closes(),1);owner.release();
});
test('modal key ownership preserves native text undo and honors composing or child-prevented Escape',()=>{
 const f=fixture(),owner=f.acquire();f.input.focus();const undo=f.key('z',{ctrlKey:true});owner.keydown(undo);assert.equal(undo.stopped,true);assert.equal(undo.defaultPrevented,false);
 owner.keydown(f.key('Escape',{isComposing:true}));owner.keydown(f.key('Escape',{defaultPrevented:true}));assert.equal(f.closes(),0);owner.release();
});
test('modal ordinary close restores connected opener, removed opener uses stable fallback',()=>{
 for(const remove of [false,true]){const f=fixture(),owner=f.acquire();owner.release();f.detach(f.element);if(remove)f.opener.isConnected=false;f.flush();assert.equal(f.doc.activeElement,remove?f.fallback:f.opener);}
});

test('return barrier settles after actual focus restoration and abort/replacement retire waiters',async()=>{
 const f=fixture();assert.equal(typeof f.manager.waitForReturn,'function');assert.equal(f.manager.waitForReturn(),null);
 const first=f.acquire();first.release();f.detach(f.element);
 let settled=false;const pending=f.manager.waitForReturn();pending.then(()=>{settled=true;});
 await Promise.resolve();assert.equal(settled,false);f.flush();await pending;assert.equal(f.doc.activeElement,f.opener);assert.equal(settled,true);
 const next=f.node({modal:true,managed:true}),close=f.node({parent:next});next.children=[close];const second=f.acquire({element:next,preferred:close});second.release();f.detach(next);
 const controller=new AbortController(),cancelled=f.manager.waitForReturn(controller.signal);controller.abort();await cancelled;
 const superseded=f.manager.waitForReturn();const third=f.node({modal:true,managed:true}),thirdClose=f.node({parent:third});third.children=[thirdClose];
 const active=f.acquire({element:third,preferred:thirdClose});await superseded;f.flush();assert.equal(f.doc.activeElement,thirdClose);active.release();f.detach(third);f.flush();
});

test('modal return permits explicit negative tabindex but rejects an unfocusable intermediate opener',()=>{
 for(const explicit of [false,true]){
  const f=fixture();f.opener.tabIndex=-1;f.opener.explicitTabIndex=explicit;
  const owner=f.acquire();owner.release();f.detach(f.element);f.flush();
  assert.equal(f.doc.activeElement,explicit?f.opener:f.fallback);
 }
});
test('modal explicit synchronous child destination and later autofocus win over deferred restoration',()=>{
 for(const timing of ['sync','after-unmount']){const f=fixture(),owner=f.acquire();owner.handoff();if(timing==='sync')f.fallback.focus();owner.release();f.element.isConnected=false;for(const child of f.element.children)child.isConnected=false;if(timing==='after-unmount')f.fallback.focus();f.flush();assert.equal(f.doc.activeElement,f.fallback);}
});
test('modal replacement inherits original return lineage and obsolete cleanup cannot steal new focus',()=>{
 const f=fixture(),first=f.acquire();first.release();f.detach(f.element);
 const next=f.node({modal:true,managed:true,tabIndex:-1}),close=f.node({parent:next});next.children=[close];
 const second=f.acquire({element:next,preferred:close,opener:f.doc.body});f.flush();assert.equal(f.doc.activeElement,close);
 second.release();f.detach(next);f.flush();assert.equal(f.doc.activeElement,f.opener);
});
test('modal focus owner yields to foreign snapshot modal and restores parent after nested managed close',()=>{
 const f=fixture(),first=f.acquire(),snapshot=f.node({modal:true,managed:false}),snapshotClose=f.node({parent:snapshot});snapshot.children=[snapshotClose];snapshotClose.focus();assert.equal(f.doc.activeElement,snapshotClose);
 snapshot.isConnected=false;snapshotClose.isConnected=false;
 const nested=f.node({modal:true,managed:true,tabIndex:-1}),nestedClose=f.node({parent:nested});nested.children=[nestedClose];
 const second=f.acquire({element:nested,preferred:nestedClose,opener:f.input});second.release();f.detach(nested);f.flush();assert.equal(f.doc.activeElement,f.input);
 first.release();
});
test('modal Tab from root or negative tabindex wraps deliberately and natural contenteditable remains reachable',()=>{
 const f=fixture(),editable=f.node({parent:f.element,isContentEditable:true,tabIndex:-1}),negative=f.node({parent:f.element,tabIndex:-1,explicitTabIndex:true});
 f.element.children.push(editable,negative);const owner=f.acquire();
 f.element.focus();owner.keydown(f.key('Tab',{shiftKey:true}));assert.equal(f.doc.activeElement,editable);
 negative.focus();owner.keydown(f.key('Tab'));assert.equal(f.doc.activeElement,f.close);
 editable.focus();owner.keydown(f.key('Tab'));assert.equal(f.doc.activeElement,f.close);owner.release();
});
test('modal focus skips CSS-hidden controls and unusable external focus cannot suppress return',()=>{
 const f=fixture();f.doc.defaultView={getComputedStyle:node=>({visibility:node.cssVisibility||'visible'})};
 for(const node of [f.element,f.close,f.input,f.resize,f.opener,f.fallback])node.ownerDocument=f.doc;
 f.close.cssVisibility='hidden';f.resize.cssVisibility='collapse';const owner=f.acquire();assert.equal(f.doc.activeElement,f.input);
 owner.handoff();f.fallback.focus();f.fallback.cssVisibility='hidden';owner.release();f.element.isConnected=false;for(const child of f.element.children)child.isConnected=false;f.flush();assert.equal(f.doc.activeElement,f.opener);
});
