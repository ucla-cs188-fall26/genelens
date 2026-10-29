import {privateInspectionFixture} from './helpers/private-inspection-fixture.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
function walk(node,all=[]){if(!node||typeof node!=='object')return all;if(node.type)all.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(child=>walk(child,all));else if(value&&typeof value==='object')walk(value,all);return all;}
const source=await readFile(new URL('../src/OptimizationPanel.jsx',import.meta.url),'utf8'),nodes=walk(parse(source,{sourceType:'module',plugins:['jsx']}));
function currentDraftWriter(){const env={...privateInspectionFixture(),ownsDispatch:()=>true},node=nodes.find(node=>node.type==='VariableDeclarator'&&node.id.name==='draftWritable');return Function(...Object.keys(env),'return ('+source.slice(node.init.start,node.init.end)+')')(...Object.values(env));}

test('actual panel exposes primer-only owned leaf without replacing advanced editor or Run action',()=>{
 const leaves=nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='PrimerPreparationFields');assert.equal(leaves.length,1);
 const leaf=leaves[0],attributes=Object.fromEntries(leaf.openingElement.attributes.filter(item=>item.name).map(item=>[item.name.name,item.value?.expression]));
 for(const key of ['input','kind','owner','sourceContext','readOnly','onChange','presentationContext','presentationReceipt','isPresentationCurrent'])assert.ok(attributes[key],key);
 assert.equal(source.slice(attributes.input.start,attributes.input.end),'preparationInput');assert.equal(source.slice(attributes.readOnly.start,attributes.readOnly.end),'readOnly');
 const condition=nodes.find(node=>node.type==='LogicalExpression'&&node.right===leaf);assert.ok(condition);assert.ok(source.slice(condition.left.start,condition.left.end).includes("['primer','multiplex-pcr'].includes(draftKind)"));
 assert.ok(nodes.some(node=>node.type==='JSXElement'&&node.openingElement.name.name==='textarea'&&node.openingElement.attributes.some(item=>item.name?.name==='id'&&item.value?.value==='solver-input')));
 const calls=[],classifierChoice={current:4},callback=Function('draftWritable','onInputIntent','classifierChoice','importJson','binding','return ('+source.slice(attributes.onChange.start,attributes.onChange.end)+')')(currentDraftWriter(),()=>calls.push('intent'),classifierChoice,{invalidate:()=>calls.push('invalidate')},{edit:text=>calls.push(text)});
 callback('{"step":7,"manual":true}');assert.deepEqual(calls,['intent','invalidate','{"step":7,"manual":true}']);assert.equal(classifierChoice.current,5);
 assert.equal(nodes.filter(node=>node.type==='JSXElement'&&node.openingElement.name.name==='button'&&source.slice(node.start,node.end).includes('Run optimization')).length,1);
});

test('actual primer bridge opts into exact tool writer and forwards opaque display token without scientific authority',()=>{
 const binding=nodes.find(node=>node.type==='VariableDeclarator'&&node.id.name==='draftBinding'),call=binding.init;assert.equal(call.callee.name,'useAnalysisBinding');
 const presentation=call.arguments[0].properties.find(property=>property.key.name==='primerPresentation').value;
 assert.deepEqual(presentation.properties.map(property=>[property.key.name,property.value.name]),[['writer','setInput'],['owner','primerFieldOwner'],['sourceContext','primerSourceContext'],['fragments','fragmentBuffer']]);
 const leaf=nodes.find(node=>node.type==='JSXElement'&&node.openingElement.name.name==='PrimerPreparationFields'),attribute=leaf.openingElement.attributes.find(item=>item.name?.name==='onChange').value.expression;
 const received=[],token={primerEditToken:{}},callback=Function('draftWritable','onInputIntent','classifierChoice','importJson','binding','return ('+source.slice(attribute.start,attribute.end)+')')(currentDraftWriter(),()=>{}, {current:0},{invalidate(){}},{edit:(...args)=>received.push(args)});
 callback('SIMULATED exact text',token);assert.deepEqual(received,[['SIMULATED exact text',false,token]]);
});
