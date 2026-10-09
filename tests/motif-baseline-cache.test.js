import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runAutomaticAnalysis} from '../shared/automatic-analysis.js';

class AuditedCache extends Map {
  baselineValues=new Set();
  maximumSize=0;
  set(key,value){
    if(key.startsWith('["baseline-motifs"'))this.baselineValues.add(value);
    const result=super.set(key,value);this.maximumSize=Math.max(this.maximumSize,this.size);return result;
  }
}
const reference='GAATTCACGT'.repeat(20);
const collection={id:'cache-profile',version:'fixture-1',motifs:[{
  id:'two-base-profile',version:'1',profile:[{A:.7,C:.1,G:.1,T:.1},{A:.1,C:.1,G:.7,T:.1}],threshold:0,pValueThreshold:1,
},{id:'restriction',pattern:'GAATTC'}]};
const fixture=()=>({owner:'one',domain:'project',state:{genome:'custom',chrom:'fixture',start:0,sequence:reference,reference,sourceVersion:'v1'},settings:{motifs:true,collection:collection.id,resolvedCollection:collection}});
const numerical=result=>{const {incremental,...rest}=result.motifs;return rest;};
const baseline=cache=>[...cache].find(([key])=>key.startsWith('["baseline-motifs"'))?.[1];

test('thirty edits reuse one hot immutable baseline and match full uncached scientific output',()=>{
  const cache=new AuditedCache();let input=fixture(),firstBaseline;
  for(let index=0;index<30;index++){
    input={...input,state:{...input.state,sequence:input.state.sequence.slice(0,index)+'N'+input.state.sequence.slice(index+1)}};
    const result=runAutomaticAnalysis(input,cache),oracle=runAutomaticAnalysis(input,new Map());
    assert.equal(result.layerStates.motifs.status,'ready');
    assert.deepEqual(numerical(result),numerical(oracle),'scores, hits, significance, coverage, comparisons and provenance remain exact');
    if(!index)firstBaseline=baseline(cache);
    assert.equal(baseline(cache),firstBaseline,'continuously used baseline is not displaced by old draft results');
    assert.equal(cache.baselineValues.size,1,'one scan result object, not periodic full baseline recomputation');
    assert.ok(cache.size<=12);
  }
  assert.ok(cache.maximumSize<=13,'same transient insert-then-evict bound as existing cache');
});

test('baseline numerical identity changes with reference and scoring parameters, not source-only provenance',()=>{
  const cache=new AuditedCache();let input=fixture();
  const check=()=>{const result=runAutomaticAnalysis(input,cache);assert.deepEqual(numerical(result),numerical(runAutomaticAnalysis(input)));assert.ok(cache.size<=12);return result;};
  check();const initial=baseline(cache);
  input={...input,state:{...input.state,sourceVersion:'v2'}};
  assert.equal(check().source.sourceVersion,'v2');assert.equal(baseline(cache),initial);assert.equal(cache.baselineValues.size,1);
  input={...input,state:{...input.state,reference:'T'+reference.slice(1)}};check();assert.equal(cache.baselineValues.size,2);
  input={...input,settings:{...input.settings,profileThreshold:1.25}};check();assert.equal(cache.baselineValues.size,3);
  input={...input,settings:{...input.settings,background:{A:.4,C:.2,G:.2,T:.2}}};check();assert.equal(cache.baselineValues.size,4);
  const changed={...collection,id:'changed-collection',version:'fixture-2',motifs:[{id:'other',version:'2',profile:[{A:.1,C:.7,G:.1,T:.1}],threshold:0,pValueThreshold:1}]};
  input={...input,settings:{...input.settings,collection:changed.id,resolvedCollection:changed}};check();assert.equal(cache.baselineValues.size,5);
  // Request ownership/source provenance remains current even when numerical
  // baseline inputs coincide; a source version is not an invented new sequence.
  input={...input,owner:'two',state:{...input.state,chrom:'other',sourceVersion:'v3'}};
  const rebound=check();assert.equal(rebound.owner,'two');assert.equal(rebound.source.chrom,'other');assert.equal(rebound.source.sourceVersion,'v3');assert.equal(cache.baselineValues.size,5);
});

test('reference-only scans omit unused baseline but match the previous unconditional-baseline branch exactly',async()=>{
  const url=new URL('../shared/automatic-analysis.js',import.meta.url);
  let original=await readFile(url,'utf8');
  const guard="if(input.domain!=='reference'){";
  assert.equal(original.split(guard).length,2,'oracle restores exactly the one changed baseline guard');
  original=original.replace(guard,'if(true){').replace(/from\s+(['"])(\.[^'"]+)\1/g,(_,quote,path)=>`from ${quote}${new URL(path,url).href}${quote}`);
  const {runAutomaticAnalysis:previousRun}=await import('data:text/javascript;base64,'+Buffer.from(original).toString('base64'));
  for(const halo of [undefined,{left:'AC',right:'GT',partial:false}]){
    const cache=new AuditedCache(),previousCache=new Map();
    for(const sequence of [reference,'N'+reference.slice(1),'TT'+reference.slice(2)]){
      const input={...fixture(),domain:'reference',state:{...fixture().state,sequence,reference:sequence,analysisHalo:halo},coverage:{scope:'fixture tile'}};
      const result=runAutomaticAnalysis(input,cache),previous=previousRun(input,previousCache);
      assert.deepEqual(result,previous,'all reference output, work accounting, provenance and layer states unchanged');
      assert.equal(cache.baselineValues.size,0);assert.equal(baseline(cache),undefined);assert.ok(cache.size<=12);
    }
  }
});

test('reference/project transitions create baseline only for project comparison and preserve numerical/provenance output',()=>{
  const cache=new AuditedCache();let input={...fixture(),domain:'reference'};
  const referenceResult=runAutomaticAnalysis(input,cache);
  assert.equal(cache.baselineValues.size,0);assert.equal(referenceResult.source.domain,'reference');
  input={...input,domain:'project',state:{...input.state,sequence:'N'+reference.slice(1)}};
  const projectResult=runAutomaticAnalysis(input,cache);
  assert.deepEqual(numerical(projectResult),numerical(runAutomaticAnalysis(input)));
  assert.equal(cache.baselineValues.size,1);assert.equal(projectResult.source.domain,'project');
  assert.ok(projectResult.motifs.comparison.changes.some(change=>change.type!=='retained'));
  input={...input,domain:'reference',state:{...input.state,sourceVersion:'tile-v2',reference:input.state.sequence}};
  const returned=runAutomaticAnalysis(input,cache);
  assert.deepEqual(numerical(returned),numerical(runAutomaticAnalysis(input)));
  assert.equal(returned.source.sourceVersion,'tile-v2');assert.equal(returned.source.domain,'reference');
  assert.ok(returned.motifs.comparison.changes.every(change=>change.type==='retained'));
  assert.equal(cache.baselineValues.size,1,'reference return does not scan its new unused baseline');assert.ok(cache.size<=12);
});
