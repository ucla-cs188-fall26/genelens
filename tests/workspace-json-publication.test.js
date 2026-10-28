import test from 'node:test';
import assert from 'node:assert/strict';
import {sendWorkspaceJSON,sendChromosomeOverviewJSON,sendActionAckJSON,workspaceJSONShape,WORKSPACE_SHAPE_HEADER,OVERVIEW_SHAPE_HEADER,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';
function response(settings={}){const headers=new Map();return {headers,app:{get:key=>settings[key]},set(key,value){headers.set(key.toLowerCase(),value);return this;},get(key){return headers.get(key.toLowerCase());},type(value){headers.set('content-type',value);return this;},send(value){this.body=value;return this;}};}
function actualShape(value){let objects=0,arrays=0,scalars=0,stringUnits=0,totalOwnKeys=0,totalOwnKeyUnits=0,maxOwnStringKeys=0,maxOwnKeyUnits=0,maxDepth=0;function walk(value,depth){if(value&&typeof value==='object'){const keys=Reflect.ownKeys(value),units=keys.reduce((sum,key)=>sum+key.length,0);if(Array.isArray(value))arrays++;else objects++;totalOwnKeys+=keys.length;totalOwnKeyUnits+=units;maxOwnStringKeys=Math.max(maxOwnStringKeys,keys.length);maxOwnKeyUnits=Math.max(maxOwnKeyUnits,units);maxDepth=Math.max(maxDepth,depth);for(const key of keys)if(!(Array.isArray(value)&&key==='length')){if(!Array.isArray(value))stringUnits+=key.length;walk(value[key],depth+1);}}else{scalars++;if(typeof value==='string')stringUnits+=value.length;}}walk(value,1);return {objects,arrays,scalars,stringUnits,totalOwnKeys,totalOwnKeyUnits,maxOwnStringKeys,maxOwnKeyUnits,maxDepth};}

test('native action ACK header prices the exact unchanged serialized response and preserves Express JSON settings',()=>{const value={event:{id:'view',type:'view',payload:{sceneLevel:'genome',label:'<retained>'},inverse:{type:'view',payload:{sceneLevel:'chromosome'}}},revision:3},res=response({'json escape':true,'json spaces':2});sendActionAckJSON(res,value);const shape=JSON.parse(res.headers.get(ACTION_ACK_SHAPE_HEADER.toLowerCase())),{bytes,...dimensions}=shape;assert.deepEqual(JSON.parse(res.body),value);assert.equal(bytes,Buffer.byteLength(res.body));assert.deepEqual(dimensions,actualShape(value));assert.equal(res.headers.has(WORKSPACE_SHAPE_HEADER.toLowerCase()),false);});

test('overview envelope accounts exact serialized metadata under its separate header',()=>{
 let details={unknown:'<retained>'};for(let index=0;index<100;index++)details={nested:details};
 const value={genome:'hg38',chrom:'chr11',size:1000,genes:[{start:10,end:20,details}],track:{source:'original'}},res=response({'json escape':true,'json spaces':2});
 sendChromosomeOverviewJSON(res,value);
 assert.deepEqual(JSON.parse(res.body),value);assert.equal(res.headers.has(WORKSPACE_SHAPE_HEADER.toLowerCase()),false);
 const shape=JSON.parse(res.headers.get(OVERVIEW_SHAPE_HEADER.toLowerCase())),{bytes,...dimensions}=shape;
 assert.equal(bytes,Buffer.byteLength(res.body));assert.deepEqual(dimensions,actualShape(value));assert.ok(shape.maxDepth>100);
});

test('workspace publication adds primitive source bounds without changing JSON bytes or values',()=>{
 const value={id:'workspace',state:{sequence:'ACGT',tracks:[{id:'gene',details:{'escaped\nkey':'🧬 <>&',list:Array.from({length:128},(_,index)=>index)}}]},events:[],absent:undefined};
 for(const spaces of [undefined,2])for(const escape of [false,true]){
  const res=response({'json spaces':spaces,'json escape':escape});sendWorkspaceJSON(res,value);
  let expected=JSON.stringify(value,undefined,spaces);if(escape)expected=expected.replace(/[<>&]/g,char=>char==='<'?'\\u003c':char==='>'?'\\u003e':'\\u0026');
  assert.equal(res.body,expected);const shape=JSON.parse(res.headers.get(WORKSPACE_SHAPE_HEADER.toLowerCase())),{bytes,...dimensions}=shape;
  assert.equal(bytes,Buffer.byteLength(expected));assert.deepEqual(dimensions,actualShape(JSON.parse(expected)));assert.ok(shape.maxOwnKeyUnits>=280);
 }
});

test('publication retains original replacer, toJSON and getter calls exactly once',()=>{
 const make=counter=>({get value(){counter.getter++;return 4;},nested:{toJSON(key){counter.json++;return {key,number:2};}},omit:'hidden'});
 const counts={getter:0,json:0},expectedCounts={getter:0,json:0},replacer=function(key,value){return key==='omit'?undefined:value;};
 const expected=JSON.stringify(make(expectedCounts),replacer),res=response({'json replacer':replacer});sendWorkspaceJSON(res,make(counts));
 assert.equal(res.body,expected);assert.deepEqual(counts,expectedCounts);
});

test('publication uses existing array replacer and preserves native serialization errors',()=>{
 const value={id:'w',state:{sequence:'AC',ignored:4}},replacer=['id','state','sequence'],res=response({'json replacer':replacer});sendWorkspaceJSON(res,value);assert.equal(res.body,JSON.stringify(value,replacer));
 const cyclic={};cyclic.self=cyclic;assert.throws(()=>sendWorkspaceJSON(response(),cyclic),TypeError);
 assert.throws(()=>sendWorkspaceJSON(response(),{value:1n}),TypeError);
});

test('workspace source metadata introduces no wire depth64 or byte cap',()=>{
 let value={sequence:'ACGT'};for(let index=0;index<128;index++)value={nested:value};
 const text=JSON.stringify(value),shape=workspaceJSONShape(text);assert.equal(shape.maxDepth,129);assert.equal(shape.bytes,Buffer.byteLength(text));assert.equal(shape.objects,129);
});

test('publication captures Express escape settings before mutating getters or replacers run',()=>{
 for(const from of [false,true])for(const kind of ['getter','replacer']){
  const settings={'json escape':from},res=response(settings);let value={html:'<>&'};
  if(kind==='getter')value={get html(){settings['json escape']=!from;return '<>&';}};
  else settings['json replacer']=function(key,item){settings['json escape']=!from;return item;};
  sendWorkspaceJSON(res,value);
  assert.equal(res.body,from?' {"html":"\\u003c\\u003e\\u0026"}'.trim():'{"html":"<>&"}');
 }
});
