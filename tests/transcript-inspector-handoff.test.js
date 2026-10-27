import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
const source=await readFile(new URL('../src/SceneMolecularRenderers.jsx',import.meta.url),'utf8'),nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='JSXOpeningElement'&&node.name.name==='TranscriptContextPresentation')nodes.push(node);for(const value of Object.values(node))if(value&&typeof value==='object')Array.isArray(value)?value.forEach(walk):walk(value);}
walk(parse(source,{sourceType:'module',plugins:['jsx']}));assert.equal(nodes.length,2);
for(const [index,node]of nodes.entries())test(`actual transcript chooser ${index} uses Inspector handoff and preserves standalone scene fallback`,()=>{
 const expression=node.attributes.find(attr=>attr.name?.name==='onSelect').value.expression,select=(scene,inspect)=>Function('onSelect','onInspectTranscript',`return (${source.slice(expression.start,expression.end)});`)(scene,inspect),calls=[],feature={id:'original'},options={zoom:false};
 const scene=()=>assert.fail('Explicit inspection must not take the scene popup path'),inspect=(record,intent)=>{calls.push([record,intent]);return 'inspected';};
 assert.equal(select(scene,inspect),inspect);assert.equal(select(scene,inspect)(feature,options),'inspected');assert.deepEqual(calls,[[feature,options]]);assert.equal(select(scene,undefined),scene);
});
