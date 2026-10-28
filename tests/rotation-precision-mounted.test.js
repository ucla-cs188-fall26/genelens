import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';

async function fixture(run){
 const actor=createVerifiedToolActor('rotation-precision');
 const calls=[],owner={},props={chromosomeSpan:1000,sceneLevel:'sequence',span:72,rotation:0.3,rotationOwner:owner,isRotationCurrent:()=>true,onDetail(){},onRotationChange:event=>calls.push(Number(event.target.value))};
 try{await mountedChrome('WorkspaceViewFooter',props,async f=>run({...f,calls,owner,field:()=>f.env.nativeNodes().find(node=>node.props['aria-label']==='Rotation in radians'),text:()=>f.env.nativeNodes().map(chromeText).join(' ')}));}finally{actor.retire();}
}

test('actual rotation slider shows its current radians and offers precise text input',()=>fixture(async f=>{
 assert.ok(f.field(),'MENU10 requires an actual precision input beside the slider');
 assert.match(f.text(),/0\.3 rad/);
 assert.equal(f.field().props.type,'text');
 assert.deepEqual(f.calls,[]);
}));

async function type(f,value){await act(async()=>f.field().props.onChange({target:{value}}));}
async function key(f,key){const field=f.field();await act(async()=>field.props.onKeyDown({target:field,currentTarget:field,key,preventDefault(){}}));}

test('actual numeric rotation preserves incomplete input, validates bounds and commits only on Enter',()=>fixture(async f=>{
 for(const raw of ['','-','3.15']){
  await type(f,raw);assert.equal(f.field().props.value,raw);await key(f,'Enter');assert.deepEqual(f.calls,[]);
  assert.equal(f.field().props['aria-invalid'],true);assert.match(f.text(),/finite value from -3\.14 to 3\.14/);
  await key(f,'Escape');assert.equal(f.field().props.value,'0.3');
 }
 await type(f,'1.234567');assert.deepEqual(f.calls,[]);await key(f,'Enter');assert.deepEqual(f.calls,[1.234567]);
 await f.render({rotation:1.234567});assert.equal(f.field().props.value,'1.234567');assert.match(f.text(),/1\.234567 rad/);
}));

test('unrelated footer renders retain raw rotation while replacement source and stale callbacks cannot apply it',()=>fixture(async f=>{
 let allowed=true;await f.render({isRotationCurrent:()=>allowed});await type(f,'1.2');
 const field=f.field(),retained=field.props.onKeyDown;
 await f.render({span:100000});assert.equal(f.field().props.value,'1.2');
 allowed=false;await key(f,'Enter');assert.deepEqual(f.calls,[]);
 allowed=true;await f.render({rotationOwner:{}});assert.equal(f.field().props.value,'0.3');
 await act(async()=>retained({target:field,currentTarget:field,key:'Enter',preventDefault(){}}));assert.deepEqual(f.calls,[]);
 const slider=f.env.nativeNodes().find(node=>node.props['aria-label']==='Rotate DNA');
 assert.equal(slider.props.min,'-3.14');assert.equal(slider.props.max,'3.14');assert.equal(slider.props.step,'.01');
}));

test('actual App supplies its committed reference intent rather than a rotation-value identity',async()=>{
 const {parse}=createRequire(import.meta.url)('@babel/parser'),source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let footer;
 function visit(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name.name==='WorkspaceViewFooter')footer=node;for(const [key,value]of Object.entries(node))if(!['loc','start','end'].includes(key)){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}
 visit(ast);assert.ok(footer);
 for(const [name,property]of [['rotationOwner','token'],['isRotationCurrent','isCurrent']]){const value=footer.attributes.find(item=>item.name?.name===name)?.value?.expression;assert.equal(value?.type,'MemberExpression');assert.equal(value.object.name,'referenceIntent');assert.equal(value.property.name,property);}
 const callback=footer.attributes.find(item=>item.name?.name==='onRotationChange').value.expression,calls=[];let current=false;
 const rotate=Function('referenceIntent','updateView','return ('+source.slice(callback.start,callback.end)+');')({isCurrent:()=>current},value=>calls.push(value));
 rotate({target:{value:'1.25'}});assert.deepEqual(calls,[]);current=true;rotate({target:{value:'1.25'}});assert.deepEqual(calls,[{rotation:1.25}]);
});
