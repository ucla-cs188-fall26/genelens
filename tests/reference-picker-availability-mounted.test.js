import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const sequences=Array.from({length:51},(_,index)=>({name:'chr'+(index+1),size:1000}));
test('actual disabled picker explains existing unavailability and offers only explicitly supplied retry',async()=>{
 let retries=0;await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:true,unavailableReason:'Reference metadata is pending.',onRetry:()=>{retries++;},onOpen:()=>assert.fail('disabled must not browse')},async({all,render})=>{
  assert.ok(all.some(node=>node.props.role==='status'&&chromeText(node).includes('Reference metadata is pending.')));const retry=all.find(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata');assert.ok(retry);
  const rows=all.filter(node=>node.props['aria-label']?.startsWith('Open reference sequence'));assert.equal(rows.length,50);assert.ok(rows.every(node=>node.props.disabled));await act(async()=>rows[0].props.onClick());await act(async()=>retry.props.onClick());assert.equal(retries,1);
  await render({assembly:'hg19'});await act(async()=>retry.props.onClick());assert.equal(retries,1);
  const nodes=await render({onRetry:undefined});assert.equal(nodes.some(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata'),false);
 });
});
test('actual enabled picker preserves original fifty paging and exact open descriptor without mutation permission guesses',async()=>{
 const opened=[];await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:false,onOpen:value=>opened.push(value)},async({all,render})=>{
  const next=all.find(node=>node.type==='button'&&chromeText(node)==='Show next 50 sequences');await act(async()=>next.props.onClick());const nodes=await render({});const last=nodes.find(node=>node.props['aria-label']==='Open reference sequence chr51');assert.ok(last);await act(async()=>last.props.onClick());assert.equal(opened[0],sequences[50]);assert.equal(nodes.some(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata'),false);
 });
});
