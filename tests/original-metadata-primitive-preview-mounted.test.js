import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const open=async nodes=>{await act(async()=>nodes.find(node=>node.type==='details').props.onToggle({currentTarget:{open:true}}));};
const rows=nodes=>nodes.filter(node=>node.type==='li'&&node.props['data-original-metadata-index']!==undefined);
function related(nodes,button){const ids=String(button.props['aria-describedby']||'').split(/\s+/).filter(Boolean);assert.ok(ids.length);return ids.map(id=>{const targets=nodes.filter(node=>node.props.id===id);assert.equal(targets.length,1);return chromeText(targets[0]);}).join(' ');}

test('actual primitive array1001 tail is readable on bounded page without descending each occurrence',async()=>{
 const value=Array.from({length:1001},(_,index)=>index);await mountedChrome('OriginalMetadataInspection',{selection:{},value},async({all,render})=>{
  assert.equal(all.some(node=>node.type==='code'),false);await open(all);let nodes=await render({});assert.equal(rows(nodes).length,100);assert.equal(nodes.filter(node=>node.type==='code').length,100);
  await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)==='Last metadata page').props.onClick());nodes=await render({});assert.equal(rows(nodes).length,1);assert.equal(rows(nodes)[0].props['data-original-metadata-index'],1000);assert.ok(nodes.some(node=>node.type==='code'&&chromeText(node)==='1000'));const inspect=nodes.find(node=>node.type==='button'&&chromeText(node)==='Inspect 1000');assert.ok(related(nodes,inspect).includes('1000'));assert.equal(value.length,1001);
 });
});

test('number negative-zero false null empty and undefined have distinct visible original previews',async()=>{
 const value={zero:0,negativeZero:-0,no:false,nil:null,empty:'',missing:undefined};await mountedChrome('OriginalMetadataInspection',{selection:{},value},async({all,render})=>{await open(all);const nodes=await render({});const expected=['0','-0','false','null','""','undefined'];assert.deepEqual(nodes.filter(node=>node.type==='code').map(chromeText),expected);assert.ok(chromeText(rows(nodes)[4]).includes('empty string'));assert.equal(nodes.filter(node=>node.props.role==='status').length,1,'row previews must not create100 implicit live regions');for(const [index,key]of Object.keys(value).entries()){const button=nodes.find(node=>node.type==='button'&&chromeText(node)==='Inspect '+key);assert.ok(related(nodes,button).includes(expected[index]));}assert.equal(Object.is(value.negativeZero,-0),true);});
});

test('long string preview is surrogate-safe80 units with explicit truncation and unchanged full Inspect',async()=>{
 const original='A'.repeat(79)+'\uD83D\uDE00'+'TAIL';await mountedChrome('OriginalMetadataInspection',{selection:{},value:{original}},async({all,render})=>{await open(all);let nodes=await render({});const code=nodes.find(node=>node.type==='code');assert.ok(code);const preview=chromeText(code);assert.ok(preview.length<=80);assert.equal(/[\uD800-\uDBFF]$/.test(preview),false);assert.ok(chromeText(rows(nodes)[0]).includes('truncated'));assert.ok(chromeText(rows(nodes)[0]).includes('Inspect'));await act(async()=>nodes.find(node=>node.type==='button'&&chromeText(node)==='Inspect original').props.onClick());nodes=await render({});assert.ok(nodes.some(node=>node.type==='pre'&&chromeText(node)===original));});
});

test('preview never calls accessors object serializers or BigInt conversion',async()=>{
 let getters=0,serializers=0,bigints=0;const object={toJSON(){serializers++;throw Error('No serializer');},toString(){serializers++;throw Error('No coercion');},[Symbol.toPrimitive](){serializers++;throw Error('No primitive coercion');}},value={object,array:[1,2],bigint:123n};Object.defineProperty(value,'accessor',{enumerable:true,get(){getters++;throw Error('No getter');}});
 const original=BigInt.prototype.toString;BigInt.prototype.toString=function(){bigints++;throw Error('No eager BigInt conversion');};
 try{await mountedChrome('OriginalMetadataInspection',{selection:{},value},async({all,render})=>{await open(all);const nodes=await render({});assert.equal(rows(nodes).length,4);assert.equal(nodes.some(node=>node.type==='code'),false);assert.equal(getters,0);assert.equal(serializers,0);assert.equal(bigints,0);assert.ok(chromeText(rows(nodes)[2]).includes('bigint'));});}finally{BigInt.prototype.toString=original;}
});
