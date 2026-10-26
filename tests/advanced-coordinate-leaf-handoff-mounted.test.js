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
test('actual detail-zero Insert ignores unused invalid End while composition event controls block preparation',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'7'}});field(env,'Edit end').props.onChange({target:{value:'-'}});});
 let start=field(env,'Edit start');assert.equal(typeof start.props.onCompositionStart,'function');await act(async()=>start.props.onCompositionStart({target:start,currentTarget:start}));
 await act(async()=>button(env,'Insert').props.onClick({detail:0}));assert.equal(button(env,'Confirm insertion'),undefined,'native composition cannot stage review');
 start=field(env,'Edit start');await act(async()=>start.props.onCompositionEnd({target:start,currentTarget:start}));await act(async()=>button(env,'Insert').props.onClick({detail:0}));assert.ok(button(env,'Confirm insertion'));assert.equal(field(env,'Edit end').props.value,'-');assert.equal(f.issued.length,0);
 await act(async()=>button(env,'Confirm insertion').props.onClick());assert.deepEqual(f.issued[0].payload,{start:7,end:7,sequence:'TT'});
}));
test('actual raw blank/blur stays visible; Escape reverts and unmodified Enter alone commits exact exponent coordinates',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:''}});field(env,'Edit end').props.onChange({target:{value:'5'}});});let input=field(env,'Edit start');await act(async()=>input.props.onBlur({target:input,currentTarget:input}));assert.equal(field(env,'Edit start').props.value,'');assert.equal(f.fields.range.start,2);
 const event=(node,key,extra={})=>({key,target:node,currentTarget:node,preventDefault(){},...extra});input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Escape')));assert.equal(field(env,'Edit start').props.value,'2');assert.equal(f.fields.range.start,2);
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'3e0'}}));input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter',{ctrlKey:true})));assert.equal(f.fields.range.start,2);input=field(env,'Edit start');await act(async()=>input.props.onKeyDown(event(input,'Enter')));assert.deepEqual(f.fields.range,{start:3,end:5});assert.equal(f.issued.length,0);
}));
test('actual semantic no-op raw value preserves a staged comparison and original confirmation',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'2'}});field(env,'Edit end').props.onChange({target:{value:'5'}});});await act(async()=>button(env,'Replace').props.onClick());const confirm=button(env,'Confirm replacement').props.onClick;
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'2'}}));await act(async()=>confirm());assert.equal(f.issued.length,1);assert.deepEqual(f.issued[0].payload,{start:2,end:5,sequence:'TT'});
}));
test('retained action callback cannot change coordinates after committed mutation permission replacement',()=>fixture(async({env,render,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'4'}});field(env,'Edit end').props.onChange({target:{value:'8'}});});const old=button(env,'Replace').props.onClick;await render({mutationDisabled:true});await act(async()=>old());assert.deepEqual(f.fields.range,{start:2,end:5});assert.equal(button(env,'Confirm replacement'),undefined);assert.deepEqual(f.issued,[]);
}));
test('actual canonical DNA source replacement retires partial raw coordinates even with the same physical UI field key',()=>fixture(async({env,render,f})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));assert.equal(field(env,'Edit start').props.value,'-');f.canonical({id:'source-replaced',userId:'actor',type:'edit',payload:{start:0,end:1,sequence:'T'}});await render({});assert.equal(field(env,'Edit start').props.value,'2');assert.deepEqual(f.issued,[]);
}));
test('modal-like presentation owner change preserves partial coordinates while old field callbacks retire',()=>fixture(async({env,render,f})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));const old=field(env,'Edit start').props.onChange;f.uiCurrent={};await render({uiOwner:f.uiCurrent});assert.equal(field(env,'Edit start').props.value,'-');await act(async()=>old({target:{value:'9'}}));assert.equal(field(env,'Edit start').props.value,'-');assert.deepEqual(f.issued,[]);
}));
test('source reset remains pending while READ is unavailable and never re-adopts old raw on later availability',()=>fixture(async({env,render,f})=>{
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));const owner=f.uiCurrent;f.uiCurrent={};f.canonical({id:'source-during-read-loss',userId:'actor',type:'edit',payload:{start:0,end:1,sequence:'T'}});await render({});assert.equal(field(env,'Edit start').props.value,'2');
 f.uiCurrent=owner;await render({});assert.equal(field(env,'Edit start').props.value,'2','unavailable reset must not adopt old source raw on a later neutral render');assert.deepEqual(f.issued,[]);
}));
test('exact native exponent event sequence preserves original raw text under its own committed echo',()=>fixture(async({env,f})=>{
 const event=(node,key)=>({key,target:node,currentTarget:node,preventDefault(){}});
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'2'}}));await act(async()=>field(env,'Edit end').props.onChange({target:{value:'4'}}));let end=field(env,'Edit end');await act(async()=>end.props.onKeyDown(event(end,'Enter')));
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'-'}}));await act(async()=>field(env,'Edit end').props.onChange({target:{value:'2e'}}));let start=field(env,'Edit start');await act(async()=>start.props.onKeyDown(event(start,'Escape')));
 await act(async()=>field(env,'Edit start').props.onChange({target:{value:'3e0'}}));start=field(env,'Edit start');await act(async()=>start.props.onBlur({target:start,currentTarget:start}));await act(async()=>field(env,'Edit end').props.onChange({target:{value:'6'}}));end=field(env,'Edit end');await act(async()=>end.props.onKeyDown(event(end,'Enter')));
 assert.deepEqual(f.fields.range,{start:3,end:6});assert.equal(field(env,'Edit start').props.value,'3e0');assert.equal(field(env,'Edit end').props.value,'6');assert.deepEqual(f.issued,[]);
}));
test('actual wrapped replacement input preserves exponent coordinates through preparation and Cancel',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'3e0'}});field(env,'Edit end').props.onChange({target:{value:'6'}});});const end=field(env,'Edit end');await act(async()=>end.props.onKeyDown({key:'Enter',target:end,currentTarget:end,preventDefault(){}}));assert.equal(field(env,'Edit start').props.value,'3e0');
 await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:'GG'}}));assert.equal(field(env,'Edit start').props.value,'3e0','replacement is form input, not a new coordinate target');await act(async()=>button(env,'Replace').props.onClick());assert.ok(button(env,'Confirm replacement'));await act(async()=>button(env,'Cancel review').props.onClick());assert.equal(field(env,'Edit start').props.value,'3e0');assert.deepEqual(f.issued,[]);
}));
test('replacement preserves partial coordinate text but retires the original comparison and Confirm callback',()=>fixture(async({env,f})=>{
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'2'}});field(env,'Edit end').props.onChange({target:{value:'5'}});});await act(async()=>button(env,'Replace').props.onClick());const old=button(env,'Confirm replacement').props.onClick;
 await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:'GC'}}));await act(async()=>old());assert.equal(button(env,'Confirm replacement'),undefined);assert.deepEqual(f.issued,[]);
 await act(async()=>{field(env,'Edit start').props.onChange({target:{value:'-'}});field(env,'Edit end').props.onChange({target:{value:'2e'}});});await act(async()=>field(env,'Replacement DNA').props.onChange({target:{value:'AT'}}));assert.equal(field(env,'Edit start').props.value,'-');assert.equal(field(env,'Edit end').props.value,'2e');assert.deepEqual(f.fields.range,{start:2,end:5});assert.deepEqual(f.issued,[]);
}));
