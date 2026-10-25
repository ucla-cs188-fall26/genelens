import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {createModalSession} from '../shared/modal-session.js';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';

for(const [panel,label,value,min,max]of [['inspector','Properties width (pixels)',290,240,600],['tools','Tool panel width (pixels)',650,320,1000]])test('actual '+panel+' width accepts a staged replacement before explicit valid commit',async()=>{
 const changes=[],presentation={panelWidths:{inspector:290,tools:650},windowSizes:{},shelfDensity:'comfortable'};
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation,onChange:patch=>changes.push(patch)},async({env,render})=>{
  const field=()=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.type==='number'&&node.props.min===min&&node.props.max===max);
  assert.equal(field().props.value,value);assert.deepEqual(changes,[]);
  for(const raw of ['4','40','400']){await act(async()=>field().props.onChange({target:{value:raw}}));await render({});assert.equal(String(field().props.value),raw,'native draft text must survive incomplete/out-of-range typing');assert.deepEqual(changes,[],'typing is not an implicit canonical commit');}
  assert.equal(typeof field().props.onKeyDown,'function');let prevented=0;const target={};await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault:()=>prevented++}));
  assert.equal(prevented,1);assert.equal(changes.length,1);assert.equal(changes[0].panelWidths[panel],400);assert.equal(changes[0].windowSizes[panel==='inspector'?'properties':'tools'].width,400);
 });
});

test('blank and invalid widths stay local; Escape restores canonical without writes and Enter honors native modifiers/IME',async()=>{
 const changes=[];
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650}},onChange:patch=>changes.push(patch)},async({env,render})=>{
  const field=()=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240),key=async(name,extra={})=>{const target={};let prevented=0;await act(async()=>field().props.onKeyDown({key:name,target,currentTarget:target,preventDefault:()=>prevented++,...extra}));return prevented;};
  for(const raw of ['', '40', '601']){await act(async()=>field().props.onChange({target:{value:raw}}));await render({});assert.equal(String(field().props.value),raw);assert.equal(field().props['aria-invalid'],true);assert.equal(await key('Enter'),1);assert.deepEqual(changes,[]);assert.equal(String(field().props.value),raw);}
  assert.equal(await key('Escape'),1);assert.equal(field().props.value,290);assert.deepEqual(changes,[]);
  await act(async()=>field().props.onChange({target:{value:'400'}}));
  for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{keyCode:229},{nativeEvent:{isComposing:true}},{defaultPrevented:true}])assert.equal(await key('Enter',extra),0);
  assert.deepEqual(changes,[]);assert.equal(field().props.value,'400');assert.equal(await key('Enter'),1);assert.equal(changes.length,1);
 });
});

test('current staged width callback survives neutral parent rerender and preserves latest other-panel geometry',async()=>{
 const changes=[];
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650},windowSizes:{tools:{width:650,height:444}},shelfDensity:'compact'},onChange:patch=>changes.push(patch)},async({env,render})=>{
  const field=()=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240);
  await act(async()=>field().props.onChange({target:{value:'400'}}));const retained=field().props.onKeyDown;
  await render({presentation:{panelWidths:{inspector:290,tools:700},windowSizes:{tools:{width:700,height:555}},shelfDensity:'comfortable'}});assert.equal(field().props.value,'400');
  const target={};await act(async()=>retained({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(changes,[{panelWidths:{inspector:400,tools:700},windowSizes:{tools:{width:700,height:555},properties:{width:400}}}]);
 });
});

test('scoped actor/modal intent denies retained width edits before React and fresh opening does not adopt the old draft',async()=>{
 const owner={},replacement={},changes=[];let active=owner;const modal=createModalSession('layout-arrangement'),opening=modal.capture();
 const scope={draftOwner:owner,draftOpening:opening,isCurrentDraft:(expected,ticket)=>active===expected&&modal.isCurrent(ticket)};
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650}},onChange:patch=>changes.push(patch),...scope},async({env,render})=>{
  const field=()=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240);
  await act(async()=>field().props.onChange({target:{value:'400'}}));const oldChange=field().props.onChange,oldEnter=field().props.onKeyDown;
  active=replacement;await act(async()=>oldChange({target:{value:'500'}}));assert.equal(field().props.value,'400');
  active=owner;modal.intent();const target={};await act(async()=>oldEnter({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(changes,[]);
  await render({draftOpening:modal.capture()});assert.equal(field().props.value,290);await act(async()=>oldChange({target:{value:'500'}}));assert.equal(field().props.value,290);
  await act(async()=>field().props.onChange({target:{value:'450'}}));await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.equal(changes.length,1);assert.equal(changes[0].panelWidths.inspector,450);
 });
});

test('older local text intent, replaced layout and unmounted width callbacks cannot commit',async()=>{
 const changes=[];let retained;
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650}},onChange:patch=>changes.push(patch)},async({env,render})=>{
  const field=()=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240),old=field().props.onChange;
  await act(async()=>old({target:{value:'400'}}));await act(async()=>old({target:{value:'500'}}));assert.equal(field().props.value,'400','old input intent cannot overwrite a newer staged draft');
  retained=field().props.onKeyDown;await render({layout:'immersive'});assert.equal(field().props.value,290);const target={};await act(async()=>retained({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(changes,[]);
  await render({layout:'studio'});assert.equal(field().props.value,290,'layout ABA cannot resurrect abandoned text');await act(async()=>retained({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.deepEqual(changes,[]);
  await act(async()=>field().props.onChange({target:{value:'450'}}));retained=field().props.onKeyDown;
 });
 const target={};retained({key:'Enter',target,currentTarget:target,preventDefault(){}});assert.deepEqual(changes,[],'literal handler after unmount is inert');
});

test('different width draft survives explicit other-field commit and partial scope fails closed',async()=>{
 const changes=[];
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650}},onChange:patch=>changes.push(patch)},async({env,render})=>{
  const field=min=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===min);
  await act(async()=>field(240).props.onChange({target:{value:'400'}}));await act(async()=>field(320).props.onChange({target:{value:'700'}}));const target={};await act(async()=>field(240).props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.equal(changes.length,1);assert.equal(field(320).props.value,'700');
  await render({draftOwner:{}});assert.equal(field(240).props.readOnly,true);await act(async()=>field(240).props.onChange({target:{value:'500'}}));assert.equal(field(240).props.value,290);assert.equal(changes.length,1);
 });
});

test('a reentrant scope reader cannot inject a different width while validating Enter',async()=>{
 const owner={},opening={},changes=[];let nested,inject=false;
 await mountedChrome('LayoutArrangement',{layout:'studio',presentation:{panelWidths:{inspector:290,tools:650}},onChange:patch=>changes.push(patch),draftOwner:owner,draftOpening:opening,isCurrentDraft:()=>{if(inject){inject=false;nested({target:{value:'500'}});}return true;}},async({env})=>{
  const field=()=>env.nativeNodes().find(node=>node.tag==='input'&&node.props.min===240);await act(async()=>field().props.onChange({target:{value:'400'}}));nested=field().props.onChange;inject=true;const target={};await act(async()=>field().props.onKeyDown({key:'Enter',target,currentTarget:target,preventDefault(){}}));assert.equal(changes.length,1);assert.equal(changes[0].panelWidths.inspector,400,'only the original explicit input can commit');
 });
});
