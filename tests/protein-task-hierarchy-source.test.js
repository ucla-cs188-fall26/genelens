import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {parse}=createRequire(import.meta.url)('@babel/parser');
const walk=(node,out=[])=>{if(!node||typeof node!=='object')return out;if(node.type)out.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(item=>walk(item,out));else if(value&&typeof value==='object')walk(value,out);return out;};

test('actual protein panel places task heading and chooser before routine monitoring without removing its controller',async()=>{
 const source=await readFile(new URL('../src/AlphaFoldPanel.jsx',import.meta.url),'utf8'),nodes=walk(parse(source,{sourceType:'module',plugins:['jsx']}));
 const jsx=nodes.filter(node=>node.type==='JSXElement'),monitor=jsx.filter(node=>node.openingElement.name.name==='JobMonitoringControls');
 const heading=jsx.find(node=>node.openingElement.name.name==='h2'&&source.slice(node.start,node.end).includes('AlphaFold'));
 const chooser=jsx.find(node=>node.openingElement.attributes.some(attr=>attr.type==='JSXAttribute'&&attr.name.name==='aria-label'&&attr.value?.value==='Protein task'));
 assert.equal(monitor.length,1,'retain the original single mounted monitor controller');assert.ok(heading);assert.ok(chooser,'actual normative chooser exists before hierarchy test');
 assert.ok(heading.start<monitor[0].start&&chooser.start<monitor[0].start,'routine monitor currently precedes the actual task heading and chooser');
});
