import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeEvidence} from '../shared/evidence-viewport.js';
import {normalizeEvidence} from '../shared/evidence.js';
import {originalSummary} from './helpers/evidence-summary-original.js';
const point=(at,id)=>({id,start:at,end:at,value:0,anchor:{kind:'boundary',start0:at,end0:at}});
function compare(rows,start,end,count=128,options={}){
 const before=structuredClone(rows);
 for(const family of ['interval','signal','other'])assert.deepEqual(summarizeEvidence(rows,start,end,family,count,options),originalSummary(rows,start,end,family,count,options));
 assert.deepEqual(rows,before);
}
test('literal original differential preserves stable clipped-start ties, duplicate occurrences and fractional last-bin oddities',()=>{
 const duplicate={start:-10,end:91.125,value:1e16};
 const rows=[duplicate,{start:-20,end:0.125,value:-1e16},{start:-30,end:64.125,value:1},duplicate,{start:0.25,end:1.25,value:0},{start:1,end:1.9999999999999998,value:null},{start:1.5,end:2.5,value:''},{start:2,end:3.0000000000000004,value:-0},{start:90,end:200,value:'-3'},point(0,'left'),point(64,'internal'),point(128,'final')];
 for(const count of [1,3,7,128])compare(rows,0,128,count,{sourceEnd:128});
 compare(rows,0.125,128.875,128);compare(rows,0,4,4);
 const fractional=summarizeEvidence([{start:0,end:2.5,value:1}],0,4,'interval',4);
 assert.equal(fractional.bins[2].recordCount,0);assert.equal(fractional.bins[2].coveredBases,0);
 // End sorting is observably wrong here: stable input ties yield .71, while
 // ascending end ties yield .70 because the coveredBases arithmetic regroups.
 const ends=[405048.9733926952,35371202230.45349,462697994.4296181,47260488290339.71,9280285378918.05,65237609.48330164,9171713003.888725,57126285.787671804];
 const tied=ends.map(end=>({start:-1,end,value:1}));compare(tied,0,50000000000000,1);
 assert.equal(summarizeEvidence(tied,0,50000000000000,'interval',1).bins[0].coveredBases,47260488290339.71);
});
test('seeded integer/fractional rows, gaps, signed/missing values and true boundaries match every original field',()=>{
 let seed=0x12345678;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 for(let trial=0;trial<100;trial++){
  const rows=[];for(let i=0;i<40;i++){const start=Math.floor(random()*180)-20+(trial%2?random():0),end=start+Math.floor(random()*140)+(trial%2?random():0);rows.push({id:`${trial}-${i}`,start,end,value:[null,undefined,'',0,-7,'4.5',1e16,-1e16][i%8]});}
  rows.push(point(0,'left'),point(43,'edge'),point(129,'right'));compare(rows,0,129,[1,3,128][trial%3],{sourceEnd:trial%2?129:null});
 }
});
test('actual normalizeEvidence producer rows and original empty/count/error behavior remain exact',()=>{
 const context={assembly:'hg38',track:'catalog',chrom:'chr1',format:'bed',sourceVersion:'v1'};
 const rows=[{start:0,end:128,score:0},{start:4,end:30,score:-2},{start:30,end:30,score:null},{start:100,end:129,value:'3'}].map((row,index)=>normalizeEvidence(row,context,index));compare(rows,0,129);
 for(const count of [0,-1,0.5,NaN,3])compare([],0,10,count);
 for(const [start,end] of [[0,0],[3,2],[0.25,0.75]])compare([],start,end,128);
 for(const invalid of [null,undefined]){assert.throws(()=>summarizeEvidence(invalid,0,10,'signal'),TypeError);assert.throws(()=>originalSummary(invalid,0,10,'signal'),TypeError);}
});
function countTuples(run){
 const push=Array.prototype.push;let tuples=0;
 Array.prototype.push=function(...items){for(const item of items)if(Array.isArray(item)&&item.length===2&&item.every(Number.isFinite))tuples++;return Reflect.apply(push,this,items);};
 try{run();return tuples;}finally{Array.prototype.push=push;}
}
test('actual helper does not allocate one numeric interval tuple per row per bin',()=>{
 const rows=Array.from({length:257},(_,i)=>({id:`row-${i}`,start:0,end:128,value:i%2?-1:1}));
 assert.equal(countTuples(()=>originalSummary(rows,0,128,'signal')),257*128);
 const tuples=countTuples(()=>summarizeEvidence(rows,0,128,'signal'));
 assert.ok(tuples<=2*rows.length,`numeric interval tuple allocations ${tuples} exceed linear fixture bound ${2*rows.length}`);
 compare(rows,0,128);
});
