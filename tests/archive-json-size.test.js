import test from 'node:test';
import assert from 'node:assert/strict';
import {jsonUtf8Size} from '../shared/archive-json-size.js';
import {assertArchiveLogicalBounds} from '../shared/archive-catalog.js';

test('logical archive byte accounting exactly matches UTF-8 JSON for all UTF-16 code units and surrogate combinations',()=>{
 const size=value=>new TextEncoder().encode(JSON.stringify(value)).length;
 for(let code=0;code<=0xffff;code++){
  const value=String.fromCharCode(code);
  assert.equal(jsonUtf8Size(value),size(value),`code unit ${code}`);
 }
 for(const value of [null,true,false,0,-0,1.25,1e100,'"\\\n\t','DNA🧬漢字é','\ud800\udc00','\udbff\udfff','\ud800x\udc00'])assert.equal(jsonUtf8Size(value),size(value));
 let seed=20261018;
 for(let index=0;index<1000;index++){
  let text='';for(let j=0;j<20;j++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;text+=String.fromCharCode(seed&65535);}
  assert.equal(jsonUtf8Size(text),size(text));
 }
});

test('logical expansion retains exact repeated reference cost and unsafe-key/accessor rejection',()=>{
 const shared={name:'DNA🧬',values:[1,null,true,'é']},value={a:shared,b:shared};
 assert.equal(assertArchiveLogicalBounds(value).bytes,new TextEncoder().encode(JSON.stringify(value)).length);
 assert.throws(()=>assertArchiveLogicalBounds(JSON.parse('{"constructor":1}')),/Unsafe/);
 assert.throws(()=>assertArchiveLogicalBounds({get x(){throw Error('must not execute');}}),/accessors/);
});
