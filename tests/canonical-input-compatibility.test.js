import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalInput} from '../shared/analysis-run.js';

const legacy=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);

test('reused locale comparator preserves legacy canonical bytes and stable ties',()=>{
  const keys=['z','a','Z','A','é','e\u0301','e','E','10','2','01','_a','-a','a b','a_b','😀','中','ß','ss','İ','i','ı','\u0000','constructor','__proto__'];
  for(let rotation=0;rotation<keys.length;rotation++){
    const ordered=[...keys.slice(rotation),...keys.slice(0,rotation)];
    const value=Object.fromEntries(ordered.map((key,index)=>[key,{z:index,a:[null,true,{é:1,'e\u0301':2}],omitted:undefined}]));
    assert.equal(canonicalInput(value),legacy(value));
    assert.equal(canonicalInput(value),legacy(value));
  }
});

test('canonical serialization retains JSON behavior for arrays, toJSON and cycles',()=>{
  for(const value of [undefined,null,1,'text',[{z:1,a:2},undefined],new Date('2026-01-01T00:00:00Z'),{toJSON(){return {z:2,a:1};}}])assert.equal(canonicalInput(value),legacy(value));
  const cyclic={};cyclic.self=cyclic;
  let legacyError;try{legacy(cyclic);}catch(error){legacyError=error;}
  assert.ok(legacyError);
  assert.throws(()=>canonicalInput(cyclic),legacyError.constructor);
});
