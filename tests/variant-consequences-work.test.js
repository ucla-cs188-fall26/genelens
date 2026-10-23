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
  const result=drain(actual.importedVariantConsequencesWork(state,transcripts,variants,{}, {workQuantum:2}));assert.deepEqual(result.result,expected);assert.equal(JSON.stringify(result.result),JSON.stringify(expected));assert.deepEqual(actual.importedVariantConsequences(state,transcripts,variants),expected);assert.deepEqual([state,transcripts,variants],before);assert.ok(result.receipts.every(row=>row.units>0&&row.units<=2));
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
 for(const phase of ['variant-allele','variant-workload-group','variant-edit','variant-transcript'])for(const mode of ['return','retire']){
  const cache=new Map(),oracle=new Map();runAutomaticAnalysis(base,cache);originalAnalysis(base,oracle);const committed=[...cache];let current=true;
  const work=runAutomaticAnalysisWork(changed,cache,{workQuantum:1,isCurrent:()=>current});hold(work,phase);if(mode==='return')work.return();else{current=false;assert.throws(()=>work.next(),{name:'AbortError'});}assert.deepEqual([...cache],committed);
  assert.deepEqual(drain(runAutomaticAnalysisWork(changed,cache,{workQuantum:2})).result,originalAnalysis(changed,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});

test('existing record/transcript/interpretation and exact request byte boundaries remain unchanged',()=>{
 const records=Array.from({length:100},(_,index)=>variant('record-'+index,103,'G',{genotype:{sample:'sample',phased:false,alleles:[1,0]}}));
 for(const rows of [records,[...records,records[0]]])assert.deepEqual(drain(actual.scopedVariantConsequencesWork(state,[tx('+')],rows,'sample',null,{workQuantum:7})).result,original.scopedVariantConsequences(state,[tx('+')],rows,'sample'));
 for(const size of [50,51]){const transcripts=Array.from({length:size},(_,index)=>({...tx('+'),id:'tx-'+index}));assert.deepEqual(drain(actual.scopedVariantConsequencesWork(state,transcripts,[variant('one',103,'G')],'sample',null,{workQuantum:7})).result,original.scopedVariantConsequences(state,transcripts,[variant('one',103,'G')],'sample'));}
 const many=records.map(row=>({...row,alternates:['G','C','T'],genotype:{sample:'sample',phased:false,alleles:[0,1,2,3]}}));
 const capped=drain(actual.importedVariantConsequencesWork(state,[],many,{}, {workQuantum:7})).result;assert.deepEqual(capped,original.importedVariantConsequences(state,[],many));assert.equal(capped.totalInterpretations,400);assert.equal(capped.interpretations.length,200);assert.equal(capped.capped,true);
 const row=variant('bytes',103,'G',{sourceTrack:''}),baseRequest=original.prepareVariantRequest(state,[row],'sample'),baseBytes=new TextEncoder().encode(JSON.stringify(baseRequest.records)).length;
 for(const extra of [0,1]){
  const fill=131072-baseBytes+extra,sourceTrack='é'.repeat(Math.floor(fill/2))+(fill%2?'x':'');
  const rows=[{...row,sourceTrack}],request=actual.prepareVariantRequest(state,rows,'sample');assert.deepEqual(request,original.prepareVariantRequest(state,rows,'sample'));assert.equal(!!request.reason,extra===1);
  assert.deepEqual(drain(actual.scopedVariantConsequencesWork(state,[tx('+')],rows,'sample',null,{workQuantum:7})).result,original.scopedVariantConsequences(state,[tx('+')],rows,'sample'));
 }
});

test('exact aggregate coding/reference workload and all-or-none encoded result byte gates match original',()=>{
 const long={...state,start:0,sequence:'A'.repeat(30001),reference:'A'.repeat(30001)},row={...variant('ref',103,'G'),start:0,reference:'A',genotype:{sample:'sample',phased:false,alleles:[0]}};
 for(const length of [30000,30001]){
  const transcript={...tx('+'),cdsStart:0,cdsEnd:length,exons:[{start:0,end:length}]},result=drain(actual.importedVariantConsequencesWork(long,[transcript],[row],{}, {workQuantum:2048})).result;
  assert.deepEqual(result,original.importedVariantConsequences(long,[transcript],[row]));assert.equal(result.interpretations.length,length===30000?1:0);
 }
 const reference={...state,start:0,sequence:'A'.repeat(100000),reference:'A'.repeat(100000)},rows=Array.from({length:10},(_,index)=>({...row,id:'reference-'+index,genotype:{sample:'sample',phased:false,alleles:[1,0]}}));
 for(const count of [20,21]){const variants=count===20?rows:[{...rows[0],alternates:['G','C'],genotype:{sample:'sample',phased:false,alleles:[2,1,0]}},...rows.slice(1)],result=drain(actual.importedVariantConsequencesWork(reference,[],variants,{}, {workQuantum:7})).result;assert.deepEqual(result,original.importedVariantConsequences(reference,[],variants));assert.equal(result.interpretations.length,count===20?20:0);}
 const records=[variant('result-bytes',103,'G',{genotype:{sample:'sample',phased:true,phaseSet:'set',alleles:[1]}})],empty=original.importedVariantConsequences(state,[{...tx('+'),id:''}],records),baseBytes=new TextEncoder().encode(JSON.stringify({interpretations:empty.interpretations,unresolved:empty.unresolved})).length;
 for(const extra of [0,1,100]){
  const fill=524288-baseBytes+extra,id='é'.repeat(Math.floor(fill/2))+(fill%2?'x':''),transcript={...tx('+'),id};
  const result=drain(actual.importedVariantConsequencesWork(state,[transcript],records,{}, {workQuantum:7})).result;assert.deepEqual(result,original.importedVariantConsequences(state,[transcript],records));assert.equal(result.interpretations.length,extra===0?1:0);
  if(!extra)assert.equal(new TextEncoder().encode(JSON.stringify({interpretations:result.interpretations,unresolved:result.unresolved})).length,524288);
 }
});

test('finite malformed/sparse inputs and exact cache hits preserve original behavior',()=>{
 const capture=fn=>{try{return {result:fn()};}catch(error){return {name:error.name,message:error.message};}};
 for(const transcripts of [[{...tx('+'),exons:'invalid'}],[{...tx('+'),cdsSegments:[{start:100,end:111.5}]}],Array(1)])assert.deepEqual(capture(()=>drain(actual.importedVariantConsequencesWork(state,transcripts,[variant('a',103,'G')],{}, {workQuantum:7})).result),capture(()=>original.importedVariantConsequences(state,transcripts,[variant('a',103,'G')])));
 const base=input([variant('a',103,'G')]),cache=new Map();runAutomaticAnalysis(base,cache);assert.equal(drain(runAutomaticAnalysisWork(base,cache,{workQuantum:1})).receipts.some(row=>row.phase.startsWith('variant-')),false);
 const held=runAutomaticAnalysisWork(input([variant('a',103,'C')]),cache,{workQuantum:1});hold(held,'variant-edit');drain(runAutomaticAnalysisWork(base,cache,{workQuantum:1}));const committed=[...cache];assert.throws(()=>held.next(),{name:'AbortError'});assert.deepEqual([...cache],committed);
 for(const [reference,transcripts,records,options]of [[{...state,reference:undefined},[tx('+')],[],{}],[state,[tx('+')],Array(101).fill(null),{}],[state,Array(51).fill(tx('+')),[],{}],[state,[],[],{maxInterpretations:201}]])assert.deepEqual(capture(()=>actual.importedVariantConsequences(reference,transcripts,records,options)),capture(()=>original.importedVariantConsequences(reference,transcripts,records,options)));
});
