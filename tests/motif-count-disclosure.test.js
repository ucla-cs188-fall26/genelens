import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8');
const start=source.indexOf('function motifCountSummary('),end=source.indexOf('function MotifGroupedResults(',start);
assert.ok(start>=0&&end>start);
const {motifCountSummary}=await import('data:text/javascript;base64,'+Buffer.from(source.slice(start,end)+'\nexport {motifCountSummary};').toString('base64'));

test('actual motif summary discloses capped or unknown totals without presenting listed output as exhaustive',()=>{
 for(const layer of [{total:null,capped:true,hits:[{},{}]},{total:1400,capped:true,hits:[{},{}]},{total:null,capped:false,hits:[]}]){
  const text=motifCountSummary(layer);
  assert.match(text,new RegExp('^'+layer.hits.length+' listed model/position predictions'));
  assert.match(text,/non-exhaustive output; total not established/);
  assert.equal(text.includes('capped;'),layer.capped);
  assert.doesNotMatch(text,/0 sites|1400 sites|measured binding/);
 }
});

test('complete zero and positive motif totals retain prediction wording and actual summary wiring retains coverage disclosures',()=>{
 assert.equal(motifCountSummary({total:0,capped:false,hits:[]}),'0 sites (model/position predictions)');
 assert.equal(motifCountSummary({total:7,capped:false,hits:[{}]}),'7 sites (model/position predictions)');
 assert.match(source,/<summary>Motifs · \{motifCountSummary\(result\.motifs\)\}<\/summary>/);
 assert.match(source,/windows evaluated;.*skipped for ambiguity/);
 assert.match(source,/Statistics retain their loaded-tile scope/);
 assert.match(source,/Groups summarize overlapping intervals, not measured binding sites/);
 assert.match(source,/Grouping covers listed output only; omitted hits may overlap or connect these groups/);
});
