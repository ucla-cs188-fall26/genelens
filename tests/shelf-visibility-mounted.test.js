import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {arrangementShelf} from '../shared/arrangement-shelf.js';

test('each stable shelf identity retains its literal original callback',async()=>{
 const calls=[],props={mode:'orbit',onMode:value=>calls.push(value),onDock:()=>calls.push('dock'),onLayers:()=>calls.push('collection'),onProperties:()=>calls.push('properties'),onHistory:()=>calls.push('history'),onFrame:()=>calls.push('frame')};
 await mountedChrome('StudioChrome',props,async({env,render})=>{
  for(const row of arrangementShelf){
   await render({visibleToolIds:[row.id]});
   const buttons=env.nativeNodes().filter(node=>node.tag==='button');
   assert.deepEqual(buttons.map(node=>node.props['aria-label']),[row.label]);
   await act(async()=>buttons[0].props.onClick());assert.equal(calls.at(-1),row.id);
  }
  const before=calls.length;await render({visibleToolIds:[]});assert.equal(env.nativeNodes().filter(node=>node.tag==='button').length,0);assert.equal(calls.length,before);
  await render({visibleToolIds:undefined});assert.equal(env.nativeNodes().filter(node=>node.tag==='button').length,11);
 },{componentExport:'StudioToolShelf'});
});
test('hidden active mode remains escapable through original Orbit callback and busy semantics remain intact',async()=>{
 const calls=[];await mountedChrome('StudioChrome',{mode:'highlight',busy:true,visibleToolIds:['orbit','select'],onMode:mode=>calls.push(mode)},async({env})=>{
  const buttons=env.nativeNodes().filter(node=>node.tag==='button');
  assert.equal(buttons[0].props.disabled,false);assert.equal(buttons[1].props.disabled,true);
  await act(async()=>buttons[0].props.onClick());assert.deepEqual(calls,['orbit']);
 },{componentExport:'StudioToolShelf'});
});
