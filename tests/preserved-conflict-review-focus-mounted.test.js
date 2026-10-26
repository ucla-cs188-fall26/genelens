import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {viewportInkFocus} from './helpers/viewport-ink-focus.js';
import {preservedConflictCommands} from './helpers/preserved-conflict-commands.js';
import {chromeText} from './helpers/mounted-workspace-chrome.js';
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
async function fixture(run,{strict=false}={}){return preservedConflictCommands(async f=>{const commands=f.commands(),owner={},modal=f.modal.capture(),state={current:true,reader:null};return viewportInkFocus({conflict:f.conflict,range:f.range,readOnly:false,onResolve:commands.resolvePreservedConflict,onPrepareConflict:commands.preparePreservedConflict,onConfirmConflict:commands.applyPreparedConflict,reviewScope:{owner,isCurrent:()=>{state.reader?.();return state.current&&f.modal.isCurrent(modal);}}},context=>run({...context,f,state}),{strict,component:'PreservedConflictApplication'});});}
async function open(env){const invoker=button(env,'Apply proposal to selected interval');invoker.focus();await act(async()=>invoker.props.onClick({currentTarget:invoker}));return invoker;}

test('explicit review reaches actual heading and Cancel returns to literal invoker before unmount',()=>fixture(async({env,doc,focuses,reveals,f})=>{
 assert.equal(focuses.length,0);const invoker=await open(env),heading=env.nativeNodes().find(node=>node.tag==='h4');assert.ok(doc.activeElement===heading,'review heading did not receive owned focus');assert.equal(reveals.length,1);assert.deepEqual(f.calls,[]);const cancel=button(env,'Cancel review');cancel.focus();await act(async()=>cancel.props.onClick());assert.ok(doc.activeElement===invoker,'Cancel lost literal return');assert.deepEqual(f.calls,[]);
}));

test('neutral same-header clone preserves actual review heading without refocus',()=>fixture(async({env,render,focuses,f})=>{
 await open(env);const before=focuses.length,heading=env.nativeNodes().find(node=>node.tag==='h4');await render({conflict:structuredClone(f.conflict)});assert.ok(env.nativeNodes().find(node=>node.tag==='h4')===heading,'neutral clone replaced heading');assert.equal(focuses.length,before);
}));

test('new focus even followed by body during admission or reveal cannot be stolen',async()=>{
 for(const phase of ['reader','reveal'])await fixture(async({env,doc,external,state,setRevealObserver,focuses})=>{
 const other=external();let moved=false;const move=()=>{if(!moved){moved=true;other.focus();doc.activeElement=doc.body;}};if(phase==='reader')state.reader=move;else setRevealObserver(move);
 await open(env);assert.ok(moved);assert.equal(focuses.filter(item=>item.node.tag==='h4').length,0,phase+' stole focus');
 });
});

test('reentrant retirement during reveal prevents heading focus and resolution',()=>fixture(async({env,state,setRevealObserver,focuses,f})=>{
 setRevealObserver(()=>{state.current=false;});await open(env);assert.equal(focuses.filter(item=>item.node.tag==='h4').length,0);await act(async()=>button(env,'Confirm reviewed application').props.onClick());assert.deepEqual(f.calls,[]);
}));

test('source/modal retirement and disconnected invoker prevent Cancel from restoring old focus',async()=>{
 for(const mode of ['modal','owner','disconnected','hidden'])await fixture(async({env,doc,state,f})=>{
 const invoker=await open(env),cancel=button(env,'Cancel review');cancel.focus();if(mode==='modal')f.modal.intent();if(mode==='owner')state.current=false;if(mode==='disconnected')invoker.isConnected=false;if(mode==='hidden')invoker.hiddenForTest=true;await act(async()=>cancel.props.onClick());assert.ok(doc.activeElement!==invoker,mode+' restored invalid invoker');
 });
});

test('StrictMode review consumes focus once and removes transient observation listeners',()=>fixture(async({env,listeners,focuses})=>{
 await open(env);assert.equal(focuses.filter(item=>item.node.tag==='h4').length,1);assert.equal(listeners.get('focusin')?.size,1,'only current return-focus controller may remain');await act(async()=>button(env,'Cancel review').props.onClick());assert.equal(listeners.has('focusin'),false);
},{strict:true}));
