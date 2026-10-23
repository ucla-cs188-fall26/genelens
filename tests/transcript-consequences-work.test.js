import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as actual from '../shared/transcript-consequences.js';
import * as original from './helpers/transcript-consequences-original.js';
import {reviseSequence,IUPAC_COMPLEMENT} from '../shared/coordinate-model.js';
import {runAutomaticAnalysis,runAutomaticAnalysisWork} from '../shared/automatic-analysis.js';
import {runAutomaticAnalysis as originalAnalysis} from './helpers/automatic-analysis-original.js';

const rc=text=>[...text].reverse().map(base=>IUPAC_COMPLEMENT[base]).join('');
function full(strand='+'){const sequence=strand==='+'?'ATGAAACCCTAA':rc('ATGAAACCCTAA');return {genome:'custom',chrom:'SIMULATED',start:100,sequence,reference:sequence};}
const model=(strand='+')=>({id:'tx',version:'original',genome:'custom',chrom:'SIMULATED',strand,geneticCode:1,cdsStart:100,cdsEnd:112,exons:[{start:100,end:112}]});
function edit(state,start,end,sequence,id='edit'){return {...state,sequence:state.sequence.slice(0,start)+sequence+state.sequence.slice(end),sequenceRevision:reviseSequence(state,{start,end,sequence},id)};}
function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Fixture continuation bound');}
function hold(work,phase){for(let i=0;i<100000;i++){const step=work.next();if(step.done)break;if(step.value.phase===phase)return;}assert.fail('Internal transcript phase absent: '+phase);}
const input=state=>({owner:'actor:workspace',domain:'project',state,transcript:model(),transcripts:[model(),{...model('-'),id:'tx-minus'}],settings:{motifs:false,orfs:false,guides:false,primers:false}});

test('original transcript oracle exactly pins UTF8 source with only import relocation',async()=>{
 const text=(await readFile(new URL('./helpers/transcript-consequences-original.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n').replace("from '../../shared/coordinate-model.js'","from './coordinate-model.js'").replace("from '../../shared/local-orfs.js'","from './local-orfs.js'");
 const bytes=Buffer.from(text);assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),'d348a3921309602cb46cf50c992762e5ff5e9eb3');
});
test('cooperative and synchronous context/consequences exactly preserve original both-strand edits and refusals',()=>{
 assert.equal(typeof actual.transcriptContextWork,'function');assert.equal(typeof actual.localConsequencesWork,'function');
 for(const strand of ['+','-']){
  const base=full(strand),tx=model(strand),pinned={...base,start:103,sequence:base.sequence.slice(3,9),reference:base.sequence.slice(3,9),analysisReferenceSegments:[{genome:'custom',chrom:'SIMULATED',start:100,end:103,sequence:base.sequence.slice(0,3)},{genome:'custom',chrom:'SIMULATED',start:109,end:112,sequence:base.sequence.slice(9)}]};
  const fixtures=[[base,tx],[edit(base,4,4,'G'),tx],[edit(base,3,6,''),tx],[edit(edit(base,7,8,''),4,4,'G','second'),tx],[edit(base,0,0,'GGG'),tx],[edit(base,4,5,'N'),tx],[edit(pinned,0,0,'G'),tx],[edit(pinned,6,6,'G'),tx],[{...pinned,analysisReferenceSegments:[]},tx],[base,null],[{...base,draftMappingUnknown:true},tx],[base,{...tx,genome:'other'}],[base,{...tx,partial:true}],[base,{...tx,geneticCode:999}],[base,{...tx,geneticCode:28}],[base,{...tx,cdsEnd:100}],[base,{...tx,exonCompleteness:'coding-segments-only'}],[base,{...tx,format:'gtf',cdsEnd:109,cdsSegments:[{start:100,end:109}],stopCodonSegments:[{start:109,end:112}]}]];
  for(const [state,transcript]of fixtures)for(const [sync,work]of [['transcriptContext','transcriptContextWork'],['localConsequences','localConsequencesWork']]){
   const expected=original[sync](state,transcript),before=structuredClone([state,transcript]),result=drain(actual[work](state,transcript,{workQuantum:2}));assert.deepEqual(result.result,expected);assert.deepEqual(actual[sync](state,transcript),expected);assert.deepEqual([state,transcript],before);assert.ok(result.receipts.every(row=>row.units>0&&row.units<=2));
  }
 }
});
test('actual context and comparison internals yield and retire without partial results',()=>{
 assert.equal(typeof actual.localConsequencesWork,'function');
 for(const phase of ['tx-map','tx-membership','tx-translate','tx-align-baseline','tx-align-current','tx-frame-current','tx-splice-map'])for(const mode of ['return','retire']){
  let current=true;const work=actual.localConsequencesWork(edit(full(),4,4,'GGG'),model(),{workQuantum:2,isCurrent:()=>current});hold(work,phase);
  if(mode==='return')assert.deepEqual(work.return(),{done:true,value:undefined});else{current=false;assert.throws(()=>work.next(),{name:'AbortError'});}
 }
});
test('automatic isoform internal cancellation preserves committed cache, ordering and exact subsequent science',()=>{
 for(const phase of ['tx-map','tx-membership','tx-translate','tx-align-current']){
  const base=input(full()),cache=new Map(),oracle=new Map();runAutomaticAnalysis(base,cache);originalAnalysis(base,oracle);const committed=[...cache];let current=true;
  const changed=input(edit(full(),4,4,'GGG')),work=runAutomaticAnalysisWork(changed,cache,{workQuantum:2,isCurrent:()=>current});hold(work,phase);current=false;assert.throws(()=>work.next(),{name:'AbortError'});assert.deepEqual([...cache],committed);
  assert.deepEqual(drain(runAutomaticAnalysisWork(changed,cache,{workQuantum:2})).result,originalAnalysis(changed,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});
