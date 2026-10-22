// Historical regression probe, outside the default test glob. No browser/native
// claim: invoke the actual original App scene key handler on a focused viewer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {genomeControlOwnsInput} from '../../shared/genome-input-ownership.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');
const source=await readFile(new URL('../../src/App.jsx',import.meta.url),'utf8');
const nodes=[];
function visit(node){if(!node||typeof node!=='object')return;nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
visit(parse(source,{sourceType:'module',plugins:['jsx']}));
const scenes=nodes.filter(node=>node.type==='JSXOpeningElement'&&node.attributes.some(a=>a.name?.name==='ref'&&a.value?.expression?.name==='sceneElement'));
assert.equal(scenes.length,1);
const expression=scenes[0].attributes.find(a=>a.name?.name==='onKeyDown').value.expression;
test('actual original focused scene ArrowRight must issue genomic navigation instead of silently doing nothing',()=>{
  const pans=[],zoom=[],context=[];
  const handler=Function('genomeControlOwnsInput','typeFromScene','setContextMenu','panGenome','zoom','return '+source.slice(expression.start,expression.end))(genomeControlOwnsInput,()=>{},x=>context.push(x),x=>pans.push(x),x=>zoom.push(x));
  const viewer={closest:()=>null};
  handler({key:'ArrowRight',target:viewer,currentTarget:viewer,preventDefault(){}});
  assert.equal(pans.length,1,'viewer arrow must navigate through the current view owner');
  assert.deepEqual(zoom,[]);assert.deepEqual(context,[]);
});
