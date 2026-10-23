import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
test('actual AF3 panel adds structured partner preparation beside same canonical advanced JSON, not another input store',async()=>{
 const source=await readFile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url),'utf8'),nodes=[];
 function walk(node){if(!node||typeof node!=='object')return;nodes.push(node);for(const [key,value]of Object.entries(node))if(key!=='loc'){if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}}walk(parse(source,{sourceType:'module',plugins:['jsx']}));
 const textarea=nodes.find(node=>node.type==='JSXOpeningElement'&&node.name.name==='textarea'&&node.attributes.some(a=>a.name?.name==='id'&&a.value?.value==='af-partners'));assert.ok(textarea,'actual existing JSON mirror retained');assert.ok(textarea.attributes.some(a=>a.name?.name==='value'&&a.value.expression.name==='partners'));
 const forms=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.name.name==='AF3PartnerFields');assert.equal(forms.length,1,'original S17 explicit structured partner form exists');const value=forms[0].attributes.find(a=>a.name?.name==='value');assert.equal(value.value.expression.name,'partners');
});
