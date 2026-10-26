import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const text=value=>Array.isArray(value)?value.map(text).join(''):value&&typeof value==='object'?text(value.props?.children):value==null?'':String(value);
const field=(env,label)=>env.nativeNodes().find(node=>node.props['aria-label']===label);
const button=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node.props.children).trim()===label);
async function fixture(run){const actor=createVerifiedToolActor('actor');try{await mountedAdvancedEditReview(run,{ownedCoordinates:true});}finally{actor.retire();}}
test('actual pointer Replace stages latest raw pair with one gesture and issues only exact confirmed target',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'3e0'}});field(env,'Edit end').props.onChange({target:{value:'7'}});});assert.deepEqual(f.fields.range,{start:2,end:5});
 await act(async()=>button(env,'Replace').props.onClick());assert.ok(button(env,'Confirm replacement'),'one gesture must reach comparison after owned echo');assert.deepEqual(f.fields.range,{start:3,end:7});assert.equal(f.issued.length,0);
 await act(async()=>button(env,'Confirm replacement').props.onClick());assert.deepEqual(f.issued[0].payload,{start:3,end:7,sequence:'TT'});
}));
test('actual keyboard activation Insert ignores unused invalid End while Enter/Escape and IME retain raw text',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'7'}});field(env,'Edit end').props.onChange({target:{value:'-'}});});
 let start=field(env,'Edit start');assert.equal(typeof start.props.onCompositionStart,'function');await act(async()=>start.props.onCompositionStart({target:start,currentTarget:start}));
 await act(async()=>button(env,'Insert').props.onClick({detail:0}));assert.equal(button(env,'Confirm insertion'),undefined,'native composition cannot stage review');
 start=field(env,'Edit start');await act(async()=>start.props.onCompositionEnd({target:start,currentTarget:start}));await act(async()=>button(env,'Insert').props.onClick({detail:0}));assert.ok(button(env,'Confirm insertion'));assert.equal(field(env,'Edit end').props.value,'-');assert.equal(f.issued.length,0);
 await act(async()=>button(env,'Confirm insertion').props.onClick());assert.deepEqual(f.issued[0].payload,{start:7,end:7,sequence:'TT'});
}));
