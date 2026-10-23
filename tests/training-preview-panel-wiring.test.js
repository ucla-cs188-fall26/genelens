import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
function walk(node,all=[]){if(!node||typeof node!=='object')return all;if(node.type)all.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>walk(child,all));else if(value&&typeof value==='object')walk(value,all);return all;}
const source=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8'),nodes=walk(parse(source,{sourceType:'module',plugins:['jsx']}));
test('actual TrainingPanel binds passive preview to exact displayed config/current actor and retains original export text',()=>{
 const leaves=nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='TrainingDatasetPreview');assert.equal(leaves.length,1);
 const attrs=Object.fromEntries(leaves[0].openingElement.attributes.map(item=>[item.name.name,item.value.expression]));
 for(const [key,expression]of [['config','config'],['actorId','userId'],['readOnly','readOnly'],['owner','trainingPreviewOwner']])assert.equal(source.slice(attrs[key].start,attrs[key].end),expression);
 assert.equal('onChange'in attrs,false);assert.equal('onRun'in attrs,false);
 const scope=Function('work','readOnly','replaySnapshot','return ('+source.slice(attrs.sourceContext.start,attrs.sourceContext.end)+')')({id:'original-work'},true,{key:'snapshot-7'});assert.deepEqual(scope,{workspaceId:'original-work',history:'snapshot-7'});
 const exports=nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='button'&&source.slice(node.start,node.end).includes('function-dna-dataset.json'));assert.equal(exports.length,1);
 const handler=exports[0].openingElement.attributes.find(item=>item.name.name==='onClick').value.expression,calls=[],raw=' {"unknown":9007199254740993,"duplicate":1,"duplicate":2,"pairs":[]} ';
 Function('download','config','return ('+source.slice(handler.start,handler.end)+')')((name,text)=>calls.push({name,text}),raw)();assert.deepEqual(calls,[{name:'function-dna-dataset.json',text:raw}]);
 assert.ok(nodes.some(node=>node.type==='JSXElement'&&node.openingElement.name.name==='textarea'&&node.openingElement.attributes.some(item=>item.name?.name==='id'&&item.value?.value==='training-config')),'Original advanced editor remains');
 assert.equal(nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='button'&&node.openingElement.attributes.some(item=>item.name?.name==='onClick'&&item.value?.expression?.name==='train')).length,1,'Original explicit Start handler remains singular');
});
