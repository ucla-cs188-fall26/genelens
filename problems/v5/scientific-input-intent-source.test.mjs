import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {parse} from '@babel/parser';

// A source-expression probe, not a mounted Main App certificate. An explicit
// repository permits checking an authored integration before it is installed.
const repository=resolve(process.argv[2]??fileURLToPath(new URL('../..',import.meta.url)));
const source=await readFile(resolve(repository,'src/App.jsx'),'utf8'),found=[];
process.stdout.write('# Actual App raw-source SHA256: '+createHash('sha256').update(source).digest('hex')+'\n');
function visit(node){
 if(!node||typeof node!=='object')return;
 if(node.type==='VariableDeclarator'&&node.id?.name==='scientificInputIntent')found.push(node.init);
 for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
}
visit(parse(source,{sourceType:'module',plugins:['jsx']}));
assert.equal(found.length,1,'The selected actual App must install exactly one scientificInputIntent adapter.');
assert.equal(found[0].type,'ArrowFunctionExpression');
const instantiate=Function('recordedAppIntent','recordedAppOwner','referenceAuthority','privateAppInspections','documentInputIntent','return ('+source.slice(found[0].start,found[0].end)+');');

function fixture({matching=true,authorized=true,bridges=true}={}){
 const owner=Object.freeze({}),successor=Object.freeze({}),original=Symbol('original'),calls=[],result=Object.freeze({originalReturn:true});
 const intent={current:{owner:matching?owner:successor,intent:original}},privateBridges=bridges?Object.fromEntries(['optimization','research'].map(name=>[name,{cancelPending(){calls.push({name,intent:intent.current.intent});}}])):null;
 const handler=(...args)=>{calls.push({name:'original',args});return result;};
 const invoke=instantiate(intent,owner,{isCurrent(){calls.push({name:'authority'});return authorized;}},privateBridges,handler);
 return {intent,original,calls,result,invoke};
}

test('actual Main input intent rotates before cancelling its two pending bridges and delegates exact arguments/return',()=>{
 const f=fixture(),args=[Object.freeze({raw:'9007199254740993'}),undefined,null];
 assert.equal(f.invoke(...args),f.result);
 assert.equal(typeof f.intent.current.intent,'symbol');assert.notEqual(f.intent.current.intent,f.original);
 assert.deepEqual(f.calls.map(call=>call.name),['authority','optimization','research','original']);
 for(const call of f.calls.filter(call=>call.name==='optimization'||call.name==='research'))assert.equal(call.intent,f.intent.current.intent);
 assert.deepEqual(f.calls.at(-1).args,args);assert.equal(f.calls.at(-1).args[0],args[0]);
});

test('a retired App owner cannot rotate or cancel its successor but preserves the original handler contract',()=>{
 const f=fixture({matching:false}),argument=Object.freeze({source:'newer owner'});
 assert.equal(f.invoke(argument),f.result);assert.equal(f.intent.current.intent,f.original);
 assert.deepEqual(f.calls,[{name:'original',args:[argument]}]);
});

test('unverified authority leaves pending ownership unchanged while original delegation still runs',()=>{
 const f=fixture({authorized:false});assert.equal(f.invoke('raw'),f.result);assert.equal(f.intent.current.intent,f.original);
 assert.deepEqual(f.calls,[{name:'authority'},{name:'original',args:['raw']}]);
});

test('an admitted owner before publisher readiness still preserves exact original input behavior',()=>{
 const f=fixture({bridges:false});assert.equal(f.invoke('raw'),f.result);assert.notEqual(f.intent.current.intent,f.original);
 assert.deepEqual(f.calls.map(call=>call.name),['authority','original']);
});
