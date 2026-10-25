import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../shared/evidence-progress-wire.js',import.meta.url),'utf8');
// Literal retained pre-refactor oracle. Differential coverage must not silently
// become the new implementation testing itself after wire integration.
const original="function canonical(value){if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';return JSON.stringify(value);}";
const oracle=new Function("const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);"+original+'return (a,b)=>canonical(a)===canonical(b);')();
const library=()=>import('../shared/evidence-wire-equality.js');

test('feature continuity comparison preserves signed zero and refuses unsupported own data',async()=>{
 const {sameEvidenceJSON}=await library(),options={preserveSignedZero:true};
 assert.equal(sameEvidenceJSON([{x:-0}],[{x:0}],options),false);
 assert.equal(sameEvidenceJSON([{fetchedAt:'old'}],[{fetchedAt:'new'}],options),false);
 assert.equal(sameEvidenceJSON([{x:1},{x:1}],[{x:1}],options),false);
 assert.equal(sameEvidenceJSON([{x:1}],[{x:1}],options),true);
 for(const value of [[,],[undefined],[Infinity],[NaN],Object.defineProperty({},'x',{get(){throw Error('must not invoke');},enumerable:true}),Object.assign([],{extra:1})])assert.throws(()=>sameEvidenceJSON(value,value,options),TypeError);
 assert.equal(sameEvidenceJSON(-0,0),true,'legacy wire equality unchanged');
});
test('retained original canonical oracle distinguishes finite JSON types/order but equates object key order and negative zero',()=>{
 assert.ok(source.includes(original)||source.includes("import {sameEvidenceJSON}"),'actual old comparator or reviewed successor wiring exists');
 assert.equal(oracle(-0,0),true);assert.equal(oracle({b:2,a:1},{a:1,b:2}),true);assert.equal(oracle([1,2],[2,1]),false);assert.equal(oracle([1,1],[1]),false);assert.equal(oracle(1,'1'),false);
});
test('iterative equality is differential with original finite JSON oracle across scalars, key order, nested arrays and exponent expansion',async()=>{
 const {sameEvidenceJSON}=await library();
 const values=[null,true,false,0,-0,1,-1,1e20,1e-7,Number.MAX_VALUE,'','🧬','"\\\n',[],[1,1],[1,'1'],{},Object.assign(Object.create(null),{a:1}),{a:null,b:[1,{c:'observed'}]},{b:[1,{c:'observed'}],a:null}];
 for(const a of values)for(const b of values)assert.equal(sameEvidenceJSON(a,b),oracle(a,b));
 for(let seed=0;seed<60;seed++){const a={['key'+seed]:[seed,-0,1e20,{name:'original',values:[true,null,'🧬']}]},b=JSON.parse(JSON.stringify(a));assert.equal(sameEvidenceJSON(a,b),oracle(a,b));b['key'+seed][3].values.reverse();assert.equal(sameEvidenceJSON(a,b),oracle(a,b));}
});
test('bounded large shallow arrays keep one traversal frame, not one frame per child pair',async()=>{
 const {sameEvidenceJSON}=await library(),a=Array.from({length:50000},(_,index)=>index%7),b=a.slice(),samples=[];
 assert.equal(sameEvidenceJSON(a,b,{onWorkspace:value=>samples.push(value)}),oracle(a,b));assert.ok(samples.length>0);assert.equal(Math.max(...samples.map(x=>x.frames)),1);assert.equal(Math.max(...samples.map(x=>x.keySlots)),0);
 b[b.length-1]=99;assert.equal(sameEvidenceJSON(a,b),oracle(a,b));
});
test('depth-bounded nested and wide-key comparisons preserve exact keys without canonical subtree strings',async()=>{
 const {sameEvidenceJSON}=await library();let a='x'.repeat(16384);for(let depth=0;depth<24;depth++)a={nested:[a],['key'+depth]:1e20};const b=JSON.parse(JSON.stringify(a)),samples=[];
 assert.equal(sameEvidenceJSON(a,b,{onWorkspace:value=>samples.push(value)}),oracle(a,b));assert.ok(Math.max(...samples.map(x=>x.frames))<=49);assert.ok(Math.max(...samples.map(x=>x.keySlots))<=96);
 const wide=Object.fromEntries(Array.from({length:12000},(_,index)=>['key'+index,index])),reverse=Object.fromEntries(Object.entries(wide).reverse());assert.equal(sameEvidenceJSON(wide,reverse),oracle(wide,reverse));delete reverse.key0;reverse.replacement=0;assert.equal(sameEvidenceJSON(wide,reverse),oracle(wide,reverse));
});
test('wire equality API rejects non-JSON/invalid scalar inputs without coercion',async()=>{
 const {sameEvidenceJSON}=await library();for(const value of [NaN,Infinity,-Infinity,undefined,1n,()=>{},Symbol('invalid')])assert.throws(()=>sameEvidenceJSON(value,value),/JSON|finite|supported/i);
 assert.throws(()=>sameEvidenceJSON({a:undefined},{a:undefined}),/JSON|supported/i);
 const cycle={};cycle.self=cycle;assert.throws(()=>sameEvidenceJSON(cycle,cycle),/JSON|supported/i);assert.throws(()=>sameEvidenceJSON(new Date(),new Date()),/JSON|supported/i);assert.throws(()=>sameEvidenceJSON(Array(2),Array(2)),/JSON|supported/i);
 const getter={};Object.defineProperty(getter,'a',{enumerable:true,get(){throw Error('Getter must not execute');}});assert.throws(()=>sameEvidenceJSON(getter,getter),/JSON|supported/i);
 const unusual=JSON.parse('{"__proto__":{"safe":true},"constructor":1}');assert.equal(sameEvidenceJSON(unusual,JSON.parse(JSON.stringify(unusual))),oracle(unusual,JSON.parse(JSON.stringify(unusual))));
});
