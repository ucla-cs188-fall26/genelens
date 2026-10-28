import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

test('reference catalogue formats only its visible page and reuses labels across neutral camera/callback renders without stale actions',async()=>{
 let formats=0;const opened=[],sequences=Array.from({length:120},(_,index)=>({name:'chr'+index,size:{toLocaleString(){formats++;return String(1000+index);}}}));
 await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:false,onOpen:row=>opened.push(['old',row])},async({env,render})=>{
  assert.equal(formats,0);assert.equal(env.nativeNodes().filter(node=>node.props['aria-label']?.startsWith('Open reference sequence ')).length,0);await act(async()=>env.nativeNodes().find(node=>node.tag==='details').props.onToggle({currentTarget:{open:true}}));
  assert.equal(formats,50);const first=env.nativeNodes().find(node=>node.props['aria-label']==='Open reference sequence chr0'),held=first.props.onClick;
  await render({onOpen:row=>opened.push(['current',row])});assert.equal(formats,50);held();assert.deepEqual(opened,[]);
  env.nativeNodes().find(node=>node.props['aria-label']==='Open reference sequence chr0').props.onClick();assert.equal(opened[0][1],sequences[0]);assert.equal(opened[0][0],'current');
  const replaced=sequences.map(row=>({...row}));await render({sequences:replaced});assert.equal(formats,100);
  const more=env.nativeNodes().find(node=>node.tag==='button'&&node.props.children==='Show next 50 sequences');await act(async()=>more.props.onClick());assert.equal(formats,200);assert.equal(env.nativeNodes().filter(node=>node.props['aria-label']?.startsWith('Open reference sequence ')).length,100);
  const heldLast=env.nativeNodes().find(node=>node.props['aria-label']==='Open reference sequence chr0').props.onClick;const count=opened.length;await act(async()=>{env.nativeNodes().find(node=>node.tag==='details').props.onToggle({currentTarget:{open:false}});heldLast();});assert.equal(opened.length,count);assert.equal(env.nativeNodes().filter(node=>node.props['aria-label']?.startsWith('Open reference sequence ')).length,0);await act(async()=>env.nativeNodes().find(node=>node.tag==='details').props.onToggle({currentTarget:{open:true}}));assert.equal(env.nativeNodes().filter(node=>node.props['aria-label']?.startsWith('Open reference sequence ')).length,100);heldLast();assert.equal(opened.length,count);
 });
});
