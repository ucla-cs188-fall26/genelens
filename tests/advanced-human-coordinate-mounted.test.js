import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const field=(env,name)=>env.nativeNodes().find(node=>node.props['aria-label']===name);
const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):node==null?'':String(node);
const button=(env,name)=>env.nativeNodes().find(node=>node.tag==='button'&&text(node.props.children).trim()===name);
async function human(run){const actor=createVerifiedToolActor('actor');try{return await mountedAdvancedEditReview(async context=>{for(const name of ['Edit start','Edit end']){const input=field(context.env,name);await act(async()=>input.props.onKeyDown({key:'Escape',target:input,currentTarget:input,preventDefault(){}}));}return run(context);},{ownedCoordinates:true,coordinateConvention:'human'});}finally{actor.retire();}}
test('human coordinate adapter displays first/last bases while the original edit target stays half-open',async()=>{
 const actor=createVerifiedToolActor('actor');
 try{await mountedAdvancedEditReview(async({env,f})=>{
  assert.equal(field(env,'Edit start').props.value,'3');
  assert.equal(field(env,'Edit end').props.value,'5');
  assert.deepEqual(f.fields.range,{start:2,end:5});
  await act(async()=>field(env,'Edit start').props.onChange({target:{value:'4'}}));
  const input=field(env,'Edit start');
  await act(async()=>input.props.onKeyDown({key:'Enter',target:input,currentTarget:input,preventDefault(){}}));
  assert.deepEqual(f.fields.range,{start:3,end:5});
  assert.deepEqual(f.issued,[]);
 },{ownedCoordinates:true,coordinateConvention:'human'});}finally{actor.retire();}
});
test('convention switches preserve the canonical target and cannot discard an incomplete raw draft',()=>human(async({env,f})=>{
 const select=field(env,'Coordinate display');assert.equal(select.props.value,'human');
 await act(async()=>select.props.onChange({target:{value:'internal'}}));
 assert.equal(field(env,'Coordinate display').props.value,'internal');assert.equal(field(env,'Edit start').props.value,'2');assert.deepEqual(f.fields.range,{start:2,end:5});
 await act(async()=>field(env,'Coordinate display').props.onChange({target:{value:'human'}}));
 const previous=field(env,'Coordinate display').props.onChange;
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));
 assert.equal(field(env,'Coordinate display').props.disabled,true);
 await act(async()=>previous({target:{value:'internal'}}));
 assert.equal(field(env,'Coordinate display').props.value,'human');assert.equal(field(env,'Edit start').props.value,'-');assert.deepEqual(f.issued,[]);
}));
test('after-last human insertion has an explicit boundary and feeds the original prepared-edit producer once',()=>human(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'13'}});field(env,'Edit end').props.onChange({target:{value:'-'}});});
 assert.match(text(field(env,'Insertion target').props.children),/after the last base.*12/);
 await act(async()=>button(env,'Insert').props.onClick());
 assert.deepEqual(f.fields.range,{start:12,end:12});assert.deepEqual(f.issued,[]);
 assert.ok(Boolean(button(env,'Confirm insertion')),'explicit insertion review must be present');
 await act(async()=>button(env,'Confirm insertion').props.onClick());
 assert.equal(f.issued.length,1);assert.equal(f.issued[0].payload.start,12);assert.equal(f.issued[0].payload.end,12);assert.equal(f.issued[0].payload.sequence,'TT');
}));
