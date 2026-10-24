import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
test('actual App always passes one committed runtime owner to evidence and reference acquisition',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),nodes=[];
 function visit(node){if(!node||typeof node!=='object')return;nodes.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'){if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}}visit(ast);
 const owners=nodes.filter(node=>node.type==='CallExpression'&&node.callee.name==='useRuntimeResourceOwner');assert.equal(owners.length,1);
 const owner=owners[0].arguments[0],property=(object,name)=>object.properties.find(item=>item.type==='ObjectProperty'&&item.key.name===name)?.value;
 assert.equal(property(owner,'authority').name,'referenceAuthority');assert.equal(property(owner,'policyName').value,'desktop-wire-logical-v2-selected');
 for(const [hook,index,field]of [['useEvidenceTracks',6,'evidence'],['useReferenceViewport',0,'reference']]){
  const calls=nodes.filter(node=>node.type==='CallExpression'&&node.callee.name===hook);assert.equal(calls.length,1);
  const resource=property(calls[0].arguments[index],'resources');assert.ok(resource,'resources must be present even before admission');
  assert.equal(resource.type,'MemberExpression');assert.equal(resource.object.name,'runtimeResources');assert.equal(resource.property.name,field);
 }
});
