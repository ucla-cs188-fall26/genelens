import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);
const field=(env,name)=>env.nativeNodes().find(node=>node.props['aria-label']===name),button=(env,name)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node.props.children).trim()===name);
async function fixture(run){const actor=createVerifiedToolActor('actor');try{return await mountedAdvancedEditReview(run,{ownedCoordinates:true});}finally{actor.retire();}}
const event=(node,key,extra={})=>({key,target:node,currentTarget:node,preventDefault(){},...extra});
const linked=(env,node)=>String(node.props['aria-describedby']||'').split(/\s+/).filter(Boolean).map(id=>{const targets=env.nativeNodes().filter(item=>item.props.id===id);assert.equal(targets.length,1,'description ID must resolve exactly once');return text(targets[0].props.children);}).join(' ');

test('actual invalid Enter links a precise Start reason without changing raw text, target or issuing',()=>fixture(async({env,f})=>{await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));const input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.equal(field(env,'Edit start').props.value,'-');assert.equal(field(env,'Edit start').props['aria-invalid'],true);assert.match(linked(env,field(env,'Edit start')),/complete.*start|start.*complete/i);assert.deepEqual(f.fields.range,{start:2,end:5});assert.deepEqual(f.issued,[]);}));
test('actual invalid blur links End bounds and a valid Insert clears unused End error without erasing it',()=>fixture(async({env,f})=>{await act(async()=>field(env,'Edit end').props.onChange({target:{value:'999'}}));let input=field(env,'Edit end');await act(async()=>input.props.onBlur(event(input)));assert.equal(field(env,'Edit end').props['aria-invalid'],true);assert.match(linked(env,field(env,'Edit end')),/0.*12|12/);await act(async()=>button(env,'Insert').props.onClick());assert.ok(button(env,'Confirm insertion'));assert.notEqual(field(env,'Edit end').props['aria-invalid'],true);assert.equal(field(env,'Edit end').props.value,'999');assert.deepEqual(f.issued,[]);}));
