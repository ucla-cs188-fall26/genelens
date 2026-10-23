import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as actual from '../shared/variant-consequences.js';
import * as original from './helpers/variant-consequences-original.js';
import {runAutomaticAnalysis,runAutomaticAnalysisWork} from '../shared/automatic-analysis.js';
import {runAutomaticAnalysis as originalAnalysis} from './helpers/automatic-analysis-original.js';

const state={genome:'custom',chrom:'SIMULATED',start:100,sequence:'ATGAAACCCTAA',reference:'ATGAAACCCTAA'};
const tx=strand=>({id:'tx-'+strand,version:'original',strand,geneticCode:1,cdsStart:100,cdsEnd:112,exons:[{start:100,end:112}]});
const variant=(id,start,alt,extra={})=>({id,genome:'custom',chrom:'SIMULATED',start,reference:state.reference[start-100]||'A',alternates:[alt],genotype:{sample:'sample',phased:true,phaseSet:'set-A',alleles:[1,0]},...extra});
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Finite variant fixture continuation bound');}
function hold(work,phase){for(let i=0;i<100000;i++){const step=work.next();if(step.done)break;if(step.value.phase===phase)return;}assert.fail('Internal variant phase absent: '+phase);}
const input=variants=>({owner:'actor:workspace',domain:'project',state,transcripts:[tx('+'),tx('-')],variants,variantSample:'sample',settings:{motifs:false,orfs:false,guides:false,primers:false}});

test('frozen variant oracle pins exact original UTF8 source with only relocated imports',async()=>{
 const text=(await readFile(new URL('./helpers/variant-consequences-original.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n').replace("from '../../shared/coordinate-model.js'","from './coordinate-model.js'").replace("from '../../shared/transcript-consequences.js'","from './transcript-consequences.js'");
 const bytes=Buffer.from(text);assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),'b7e0cf5a599b35b6bca1b9b4fea6f5e3ef06ce1c');
});
test('cooperative variant science preserves full original phase sets, alternatives, refusals and synchronous API',()=>{
 assert.equal(typeof actual.importedVariantConsequencesWork,'function');assert.equal(typeof actual.scopedVariantConsequencesWork,'function');
 const fixtures=[[],[variant('a',103,'G'),variant('b',104,'C')],[variant('a',103,'G',{genotype:{sample:'sample',phased:false,alleles:[1,1,0]}})],[variant('a',103,'G'),variant('bad',104,'C',{reference:'T'})],[null],[variant('wrong-locus',103,'G',{chrom:'other'})],[variant('symbolic',103,'<DEL>')],[variant('overlap-A',103,'G'),variant('overlap-B',103,'C')],[variant('missing-phase',103,'G',{genotype:{sample:'sample',phased:true,alleles:[1,0]}})],[variant('multi',103,'G',{alternates:['G','C'],genotype:{sample:'sample',phased:false,alleles:[2,1,0]}})]];
 for(const variants of fixtures)for(const transcripts of [[tx('+')],[tx('-')],[]]){
  const before=structuredClone([state,transcripts,variants]),expected=original.importedVariantConsequences(state,transcripts,variants);
  const result=drain(actual.importedVariantConsequencesWork(state,transcripts,variants,{}, {workQuantum:2}));assert.deepEqual(result.result,expected);assert.deepEqual(actual.importedVariantConsequences(state,transcripts,variants),expected);assert.deepEqual([state,transcripts,variants],before);assert.ok(result.receipts.every(row=>row.units>0&&row.units<=2));
  if(!variants.includes(null)){const scoped=original.scopedVariantConsequences(state,transcripts,variants,'sample');assert.deepEqual(drain(actual.scopedVariantConsequencesWork(state,transcripts,variants,'sample',null,{workQuantum:2})).result,scoped);}
 }
});
test('grouping/workload/edit/transcript/byte phases yield and cancellation retains no partial publication',()=>{
 assert.equal(typeof actual.importedVariantConsequencesWork,'function');
 const variants=[variant('a',103,'G'),variant('b',104,'C')];
 for(const phase of ['variant-allele','variant-workload-segment','variant-workload-group','variant-edit','variant-transcript','variant-bytes','tx-membership'])for(const mode of ['return','retire']){
  let current=true;const work=actual.importedVariantConsequencesWork(state,[tx('+'),tx('-')],variants,{}, {workQuantum:1,isCurrent:()=>current});hold(work,phase);
  if(mode==='return')assert.deepEqual(work.return(),{done:true,value:undefined});else{current=false;assert.throws(()=>work.next(),{name:'AbortError'});}
 }
});
test('actual automatic variant phase retirement cannot mutate committed cache/history and next result is exact',()=>{
 const base=input([variant('a',103,'G')]),changed=input([variant('a',103,'G'),variant('b',104,'C')]);
 for(const phase of ['variant-allele','variant-workload-group','variant-edit','variant-transcript']){
  const cache=new Map(),oracle=new Map();runAutomaticAnalysis(base,cache);originalAnalysis(base,oracle);const committed=[...cache];let current=true;
  const work=runAutomaticAnalysisWork(changed,cache,{workQuantum:1,isCurrent:()=>current});hold(work,phase);current=false;assert.throws(()=>work.next(),{name:'AbortError'});assert.deepEqual([...cache],committed);
  assert.deepEqual(drain(runAutomaticAnalysisWork(changed,cache,{workQuantum:2})).result,originalAnalysis(changed,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});
