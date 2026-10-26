import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);
const field=(env,name)=>env.nativeNodes().find(node=>node.props['aria-label']===name),button=(env,name)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node.props.children).trim()===name);
async function fixture(run){const actor=createVerifiedToolActor('actor');try{return await mountedAdvancedEditReview(async context=>{await act(async()=>{field(context.env,'Edit start').props.onChange({target:{value:'2'}});field(context.env,'Edit end').props.onChange({target:{value:'5'}});});return run(context);},{ownedCoordinates:true});}finally{actor.retire();}}
const event=(node,key,extra={})=>({key,target:node,currentTarget:node,preventDefault(){},...extra});
const linked=(env,node)=>String(node.props['aria-describedby']||'').split(/\s+/).filter(Boolean).map(id=>{const targets=env.nativeNodes().filter(item=>item.props.id===id);assert.equal(targets.length,1,'description ID must resolve exactly once');return text(targets[0].props.children);}).join(' ');

test('actual invalid Enter links a precise Start reason without changing raw text, target or issuing',()=>fixture(async({env,f})=>{await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));const input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.equal(field(env,'Edit start').props.value,'-');assert.equal(field(env,'Edit start').props['aria-invalid'],true);assert.match(linked(env,field(env,'Edit start')),/complete.*start|start.*complete/i);assert.deepEqual(f.fields.range,{start:2,end:5});assert.deepEqual(f.issued,[]);}));
test('actual invalid blur links End bounds and a valid Insert clears unused End error without erasing it',()=>fixture(async({env,f})=>{await act(async()=>field(env,'Edit end').props.onChange({target:{value:'999'}}));let input=field(env,'Edit end');await act(async()=>input.props.onBlur(event(input)));assert.equal(field(env,'Edit end').props['aria-invalid'],true);assert.match(linked(env,field(env,'Edit end')),/0.*12|12/);await act(async()=>button(env,'Insert').props.onClick());assert.ok(button(env,'Confirm insertion'),JSON.stringify({range:f.fields.range,feedback:env.nativeNodes().filter(node=>node.props.role==='status').map(node=>text(node.props.children)),failures:f.failures}));assert.notEqual(field(env,'Edit end').props['aria-invalid'],true);assert.equal(field(env,'Edit end').props.value,'999');assert.deepEqual(f.issued,[]);}));

test('raw intent clears prior error and valid retry commits original range without erasing exponent spelling',()=>fixture(async({env,f})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'2e'}}));let input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.equal(field(env,'Edit start').props['aria-invalid'],true);
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'3e0'}}));assert.notEqual(field(env,'Edit start').props['aria-invalid'],true);input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.deepEqual(f.fields.range,{start:3,end:5});assert.equal(field(env,'Edit start').props.value,'3e0');assert.equal(linked(env,field(env,'Edit start')),'');assert.deepEqual(f.issued,[]);
}));

test('reversed range action marks End and keeps exact raw pair without preparing',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'8'}});field(env,'Edit end').props.onChange({target:{value:'4'}});});assert.notEqual(field(env,'Edit end').props['aria-invalid'],true);await act(async()=>button(env,'Replace').props.onClick());assert.equal(field(env,'Edit end').props['aria-invalid'],true);assert.match(linked(env,field(env,'Edit end')),/at or after Start/);assert.equal(field(env,'Edit start').props.value,'8');assert.equal(field(env,'Edit end').props.value,'4');assert.equal(button(env,'Confirm replacement'),undefined);assert.deepEqual(f.fields.range,{start:2,end:5});assert.deepEqual(f.issued,[]);
}));

test('IME and modified Enter do not publish validation feedback or interrupt local editing',()=>fixture(async({env,f})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true},{nativeEvent:{isComposing:true}}]){const input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter',extra)));assert.notEqual(field(env,'Edit start').props['aria-invalid'],true);}
 let input=field(env,'Edit start');await act(async()=>input.props.onBlur(event(input,undefined,{nativeEvent:{isComposing:true}})));assert.notEqual(field(env,'Edit start').props['aria-invalid'],true);input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Escape')));assert.equal(field(env,'Edit start').props.value,'2');assert.deepEqual(f.issued,[]);
}));

test('retired target and owner callbacks cannot publish old feedback; valid text is not marked parse-invalid',()=>fixture(async({env,f,render})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'3'}}));let input=field(env,'Edit start');f.intent.invalidate();await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.notEqual(field(env,'Edit start').props['aria-invalid'],true);assert.deepEqual(f.fields.range,{start:2,end:5});
 await render({});await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));input=field(env,'Edit start');const oldKeyDown=input.props.onKeyDown,next={};f.uiCurrent=next;await render({uiOwner:next});await act(async()=>oldKeyDown(event(input,'Enter')));assert.notEqual(field(env,'Edit start').props['aria-invalid'],true);assert.deepEqual(f.issued,[]);
}));

test('precise mutation reason remains visible and feedback block reserves stable keyboard-readable space',()=>fixture(async({env,render})=>{
 await render({mutationDisabled:true,mutationUnavailableReason:'Return to your editable working project.'});assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&text(node.props.children)==='Return to your editable working project.'));
 await render({mutationDisabled:false});await act(async()=>field(env,'Edit end').props.onChange({target:{value:'999'}}));const input=field(env,'Edit end');await act(async()=>input.props.onKeyDown(event(input,'Enter')));const region=env.nativeNodes().find(node=>node.props.role==='status'&&text(node.props.children).includes('whole number'));assert.equal(region.props.style.height,'2.8em');assert.equal(region.props.style.overflowY,'auto');assert.equal(region.props.tabIndex,0);assert.match(linked(env,field(env,'Edit end')),/12/);
}));

test('unrelated replacement text preserves current invalid-coordinate explanation until coordinate intent',()=>fixture(async({env,f})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));let input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.equal(field(env,'Edit start').props['aria-invalid'],true);await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:'GG'}}));assert.equal(field(env,'Edit start').props['aria-invalid'],true,'replacement form edit erased coordinate feedback');assert.equal(field(env,'Edit start').props.value,'-');assert.deepEqual(f.issued,[]);
}));
