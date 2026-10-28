import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const sequences=Array.from({length:51},(_,index)=>({name:'chr'+(index+1),size:1000}));
test('actual disabled picker explains existing unavailability and offers only explicitly supplied retry',async()=>{
 let retries=0;await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:true,unavailableReason:'Reference metadata is pending.',onRetry:()=>{retries++;},onOpen:()=>assert.fail('disabled must not browse')},async({all,render})=>{
  await act(async()=>all.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));all=await render({});
  assert.ok(all.some(node=>node.props.role==='status'&&chromeText(node).includes('Reference metadata is pending.')));const retry=all.find(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata');assert.ok(retry);
  const rows=all.filter(node=>node.props['aria-label']?.startsWith('Open reference sequence'));assert.equal(rows.length,50);assert.ok(rows.every(node=>node.props.disabled));await act(async()=>rows[0].props.onClick());await act(async()=>retry.props.onClick());assert.equal(retries,1);
  await render({assembly:'hg19'});await act(async()=>retry.props.onClick());assert.equal(retries,1);
  const nodes=await render({onRetry:undefined});assert.equal(nodes.some(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata'),false);
 });
});
test('actual enabled picker preserves original fifty paging and exact open descriptor without mutation permission guesses',async()=>{
 const opened=[];await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:false,onOpen:value=>opened.push(value)},async({all,render})=>{
  await act(async()=>all.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));all=await render({});
  const next=all.find(node=>node.type==='button'&&chromeText(node)==='Show next 50 sequences');await act(async()=>next.props.onClick());const nodes=await render({});const last=nodes.find(node=>node.props['aria-label']==='Open reference sequence chr51');assert.ok(last);await act(async()=>last.props.onClick());assert.equal(opened[0],sequences[50]);assert.equal(nodes.some(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata'),false);
 });
});

for(const kind of ['query','query-ABA','category','limit'])test('actual same-turn '+kind+' retires old reference Open before commit but semantic noops remain usable',async()=>{
 const opened=[];await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:false,onOpen:value=>opened.push(value)},async({all,render})=>{
  await act(async()=>all.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));all=await render({});
  const query=all.find(node=>node.type==='input'),category=all.find(node=>node.type==='select'),old=all.find(node=>node.props['aria-label']==='Open reference sequence chr1');
  await act(async()=>{query.props.onChange({target:{value:''}});category.props.onChange({target:{value:'all'}});old.props.onClick();});assert.equal(opened.length,1);opened.length=0;
  await act(async()=>{
   if(kind==='limit')all.find(node=>node.type==='button'&&chromeText(node)==='Show next 50 sequences').props.onClick();
   else if(kind==='category')category.props.onChange({target:{value:'chromosome'}});
   else{query.props.onChange({target:{value:'chr1'}});if(kind==='query-ABA')query.props.onChange({target:{value:''}});}
   old.props.onClick();
  });assert.equal(opened.length,0,'old descriptor callback cannot borrow new presentation intent');
  const nodes=await render({});await act(async()=>nodes.find(node=>node.props['aria-label']==='Open reference sequence chr1').props.onClick());assert.equal(opened[0],sequences[0]);
  if(kind==='limit')assert.ok(nodes.find(node=>node.props['aria-label']==='Open reference sequence chr51'));
 });
});

test('actual same-turn query ABA retires original Retry and leaves only fresh committed Retry usable',async()=>{
 let retries=0;await mountedChrome('ReferenceSequencePicker',{assembly:'hg38',sequences,disabled:true,onRetry:()=>{retries++;},onOpen:()=>assert.fail('disabled')},async({all,render})=>{
  await act(async()=>all.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));all=await render({});
  const query=all.find(node=>node.type==='input'),old=all.find(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata');
  await act(async()=>{query.props.onChange({target:{value:'chr1'}});query.props.onChange({target:{value:''}});old.props.onClick();});assert.equal(retries,0);
  const nodes=await render({});await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)==='Retry reference metadata').props.onClick());assert.equal(retries,1);
 });
});
