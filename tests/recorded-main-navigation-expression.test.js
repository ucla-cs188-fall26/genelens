import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';

// Evaluate the exact Main expressions; this is a cold-input guard proof, not
// registration of the opaque receipt or a mounted browser/Canvas certificate.
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');let navigation,location;
function visit(node){
 if(!node||typeof node!=='object')return;
 if(node.type==='VariableDeclarator'&&node.id?.name==='recordedNavigationReceipt')navigation=node.init;
 if(node.type==='CallExpression'&&node.callee.name==='useRecordedLocationConsumer')location=node.arguments[1];
 for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
}
visit(parse(source,{sourceType:'module',plugins:['jsx']}));assert.ok(navigation&&location);
const readNavigation=Function('historyIndex','navigationPreview','work','localBrowse','return ('+source.slice(navigation.start,navigation.end)+');');
const readLocation=Function('work','localBrowse','return ('+source.slice(location.start,location.end)+');');
test('actual Main navigation and location selectors stay empty throughout cold workspace initialization',()=>{
 for(const work of [null,undefined,{}])for(const preview of [null,undefined])for(const local of [null,undefined]){
  assert.equal(readNavigation(null,preview,work,local),null);assert.equal(readLocation(work,local),null);
 }
});
test('actual Main selectors preserve exact current preview precedence, local lifetime and historical exclusion',()=>{
 const work={id:'A'},previewReceipt={},localReceipt={},preview={workspaceId:'A',recordedDisplayReceipt:previewReceipt},local={workspaceId:'A',recordedDisplayReceipt:localReceipt};
 assert.equal(readNavigation(null,preview,work,local),previewReceipt);assert.equal(readNavigation(null,null,work,local),localReceipt);assert.equal(readLocation(work,local),localReceipt);
 assert.equal(readNavigation(1,preview,work,local),null);assert.equal(readLocation(work,local),localReceipt,'history does not discard the separately retained local intent');
 assert.equal(readNavigation(null,preview,{id:'B'},local),null);assert.equal(readLocation({id:'B'},local),null);
});
