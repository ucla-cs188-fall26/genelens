import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

test('actual pin callbacks preserve unrelated arrangement fields and deny precommit owner retirement',async()=>{
 const owner={},opening={};let allowed=true,presentation={shelfPins:['orbit'],shelfOrder:[],panelWidths:{tools:440},cardPositions:{kept:{x:.2,y:.4}}},writes=0;
 const isCurrent=(candidate,ticket)=>allowed&&candidate===owner&&ticket===opening;
 const onChange=patch=>{const next=typeof patch==='function'?patch(presentation):patch;if(next){writes++;presentation={...presentation,...next};}};
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation,draftOwner:owner,draftOpening:opening,isCurrentDraft:isCurrent,onChange},async({env,render})=>{
  // Native registration belongs to the actual SettingsControl wrapper; select
  // by finite inventory order rather than inventing a field implementation.
  const fields=()=>env.nativeNodes().filter(node=>node.tag==='input'&&node.props.type==='checkbox');
  assert.equal(fields().length,11);const old=fields()[2].props.onChange;
  await act(async()=>old({target:{checked:true}}));assert.deepEqual(presentation.shelfPins,['orbit','pin']);assert.equal(writes,1);
  assert.equal(presentation.panelWidths.tools,440);assert.deepEqual(presentation.cardPositions,{kept:{x:.2,y:.4}});
  await render({presentation});
  const retained=fields()[3].props.onChange;allowed=false;
  await act(async()=>retained({target:{checked:true}}));assert.equal(writes,1);
  allowed=true;await render({draftOpening:{}});await act(async()=>retained({target:{checked:true}}));assert.equal(writes,1,'old modal callback cannot adopt a new opening');
 });
});
test('same meaningful owner survives neutral render and each accepted action composes latest arrangement',async()=>{
 const owner={},opening={};let presentation={shelfPins:[]},writes=[];
 const onChange=patch=>{assert.equal(typeof patch,'function');const next=patch(presentation);if(next){writes.push(next);presentation={...presentation,...next};}};
 await mountedChrome('LayoutArrangement',{layout:'immersive',presentation,draftOwner:owner,draftOpening:opening,isCurrentDraft:()=>true,onChange},async({env,render})=>{
  const fields=()=>env.nativeNodes().filter(node=>node.tag==='input'&&node.props.type==='checkbox');const retained=fields()[0].props.onChange;
  await render({presentation:{...presentation,windowSizes:{tools:{width:500}}}});
  await act(async()=>retained({target:{checked:true}}));assert.deepEqual(presentation.shelfPins,['orbit']);
  await render({presentation});await act(async()=>fields()[1].props.onChange({target:{checked:true}}));assert.deepEqual(presentation.shelfPins,['orbit','select']);assert.equal(writes.length,2);
 });
});
