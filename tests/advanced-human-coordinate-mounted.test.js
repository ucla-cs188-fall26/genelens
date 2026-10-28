import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedAdvancedEditReview} from './helpers/mounted-advanced-edit-review.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
const field=(env,name)=>env.nativeNodes().find(node=>node.props['aria-label']===name);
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
