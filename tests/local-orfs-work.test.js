import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as orfs from '../shared/local-orfs.js';
import {enumerateOrfs as original,GENETIC_CODES} from './helpers/local-orfs-original.js';
import {runAutomaticAnalysis,runAutomaticAnalysisWork} from '../shared/automatic-analysis.js';
import {runAutomaticAnalysis as originalAnalysis} from './helpers/automatic-analysis-original.js';

function drain(work){const receipts=[];for(let i=0;i<100000;i++){const step=work.next();if(step.done)return {result:step.value,receipts};receipts.push(step.value);}assert.fail('Explicit fixture continuation bound');}
function hold(work,phase){for(let i=0;i<100000;i++){const step=work.next();if(step.done)break;if(step.value.phase===phase)return;}assert.fail('Actual internal ORF phase absent: '+phase);}
const input=sequence=>({owner:'actor:workspace',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence,reference:sequence},settings:{motifs:false,orfs:true,orfMinLength:3,orfConfig:{strands:['+','-'],frames:[1,2,3],cap:2},guides:false,primers:false,suppressTranscriptLayer:true}});

test('frozen oracle is exact e93dcc79 source with only relative import relocation',async()=>{
 const source=(await readFile(new URL('./helpers/local-orfs-original.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n').replace("from '../../shared/genetic-code-data.js'","from './genetic-code-data.js'").replace("from '../../shared/coordinate-model.js'","from './coordinate-model.js'");
 const bytes=Buffer.from(source);assert.equal(createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'),'d01e4709cb9a8aa605367df791b0a5ffa95a00ae');
});

test('cooperative full ORF result equals frozen original for every shipped genetic code and declared policies',()=>{
 assert.equal(typeof orfs.enumerateOrfsWork,'function');
 for(const geneticCode of [...GENETIC_CODES.map(row=>row.id),999])for(const sequence of ['ATGATGAAATGATAA','TAACCCATG','CATGGGTTA','ATGAAANNNTAA',''])for(const circular of [false,true])for(const partialPolicy of ['include','complete-only']){
  const options={geneticCode,minLength:3,cap:2,circular,partialPolicy,startPolicy:'table',strands:['-','+','-'],frames:[3,1,2,1]},expected=original(sequence,options),actual=drain(orfs.enumerateOrfsWork(sequence,options,{workQuantum:7}));
  assert.deepEqual(actual.result,expected);assert.deepEqual(orfs.enumerateOrfs(sequence,options),expected);
  assert.ok(actual.receipts.every(row=>row.units>0&&row.units<=7));
 }
});
test('internal scanning, emission and retained protein translation yield even with output cap and cancel without results',()=>{
 assert.equal(typeof orfs.enumerateOrfsWork,'function');
 for(const phase of ['orf-scan','orf-emit','orf-translate','orf-orient'])for(const mode of ['return','retire']){
  let current=true;const work=orfs.enumerateOrfsWork('ATG'.repeat(40)+'TAA',{minLength:3,cap:2,circular:true},{workQuantum:7,isCurrent:()=>current});hold(work,phase);
  if(mode==='return')assert.deepEqual(work.return(),{done:true,value:undefined});else{current=false;assert.throws(()=>work.next(),{name:'AbortError'});}
 }
 const options={minLength:3,cap:1},actual=drain(orfs.enumerateOrfsWork('ATG'.repeat(60)+'TAA',options,{workQuantum:7}));assert.deepEqual(actual.result,original('ATG'.repeat(60)+'TAA',options));assert.equal(actual.result.total>actual.result.candidates.length,true);
});
test('actual automatic ORF phase cancellation leaves committed cache intact and future exact outputs unchanged',()=>{
 for(const phase of ['orf-scan','orf-emit','orf-translate'])for(const mode of ['return','retire']){
  const cache=new Map(),oracle=new Map(),base=input('ATGAAATAA');runAutomaticAnalysis(base,cache);originalAnalysis(base,oracle);const before=[...cache];let current=true;
  const changed=input('ATG'.repeat(40)+'TAA'),work=runAutomaticAnalysisWork(changed,cache,{workQuantum:7,isCurrent:()=>current});hold(work,phase);
  if(mode==='return')work.return();else{current=false;assert.throws(()=>work.next(),{name:'AbortError'});}
  assert.deepEqual([...cache],before);assert.deepEqual(drain(runAutomaticAnalysisWork(changed,cache,{workQuantum:7})).result,originalAnalysis(changed,oracle));assert.deepEqual([...cache.keys()],[...oracle.keys()]);
 }
});

test('sync refusals retain original errors and exact cached ORF hits do not rescan; newer generation retires held work',()=>{
 for(const [sequence,options]of [['INVALID',{}],['A'.repeat(100001),{}],['ATG',{minLength:2}],['ATG',{cap:1001}],['ATG',{strands:[]}],['ATG',{frames:[0]}],['ATG',{circular:'yes'}],['ATG',{startPolicy:'invented'}]]){
  let expected;try{original(sequence,options);}catch(error){expected=error.message;}
  assert.ok(expected);assert.throws(()=>orfs.enumerateOrfs(sequence,options),{message:expected});assert.throws(()=>drain(orfs.enumerateOrfsWork(sequence,options)),{message:expected});
 }
 const base=input('ATG'.repeat(30)+'TAA'),cache=new Map();runAutomaticAnalysis(base,cache);
 assert.equal(drain(runAutomaticAnalysisWork(base,cache,{workQuantum:7})).receipts.some(row=>row.phase.startsWith('orf-')),false);
 const changed=input('ATG'.repeat(40)+'TAA'),old=runAutomaticAnalysisWork(changed,cache,{workQuantum:7});hold(old,'orf-translate');
 drain(runAutomaticAnalysisWork(base,cache,{workQuantum:7}));const committed=[...cache];assert.throws(()=>old.next(),{name:'AbortError'});assert.deepEqual([...cache],committed);
});
