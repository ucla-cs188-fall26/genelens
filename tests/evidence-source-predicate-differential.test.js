import test from 'node:test';
import assert from 'node:assert/strict';
import {workingEvidenceSource} from '../shared/evidence-source-context.js';
import {initialState,applyAction} from '../shared/model.js';

// Verbatim b72434e eligibility oracle, deliberately independent of candidate.
function originalWorkingEvidenceSource(track,record,state,revision){
 const reference=revision?.reference;
 if(!record||typeof record!=='object'||Array.isArray(record)||!reference||reference.assembly!==state.genome||reference.contig!==state.chrom)return false;
 const sources=[track,track?.scope,track?.sourceScope,record,record?.scope,record?.sourceScope,record?.anchor,record?.details?.transcriptModel];
 const assemblies=sources.flatMap(source=>[source?.genome,source?.assembly]);
 const contigs=sources.flatMap(source=>[source?.chrom,source?.contig]);
 assemblies.push(record?.details?.genome);contigs.push(record?.details?.chrom);
 if(record.details?.variantRecords!==undefined){
  if(!Array.isArray(record.details.variantRecords)||record.details.variantRecords.some(variant=>!variant||typeof variant.genome!=='string'||typeof variant.chrom!=='string'))return false;
  for(const variant of record.details.variantRecords){assemblies.push(variant.genome);contigs.push(variant.chrom);}
 }
 if(assemblies.some(value=>value!==undefined&&value!==reference.assembly)||contigs.some(value=>value!==undefined&&value!==reference.contig))return false;
 if(sources.some(source=>source?.coordinatePolicy==='unresolved'))return false;
 const domains=sources.flatMap(source=>[source?.domain,source?.coordinateDomain]).filter(value=>value!==undefined);
 return domains.every(value=>['reference','project','project-source'].includes(value));
}
const state={genome:'custom',chrom:'predicate'},revision={reference:{assembly:'custom',contig:'predicate'}};
const placements=[(t,r)=>t,(t,r)=>(t.scope={}),(t,r)=>(t.sourceScope={}),(t,r)=>r,(t,r)=>(r.scope={}),(t,r)=>(r.sourceScope={}),(t,r)=>(r.anchor={}),(t,r)=>((r.details||={}).transcriptModel={})];
function parity(track,record,s=state,rev=revision){
 const before=structuredClone({track,record,s,rev});
 const outcome=predicate=>{try{return {value:predicate(track,record,s,rev)};}catch(error){return {error:[error.name,error.message]};}};
 assert.deepEqual(outcome(workingEvidenceSource),outcome(originalWorkingEvidenceSource));
 assert.deepEqual({track,record,s,rev},before);
}

test('eligibility oracle parity for every scope/field and explicit unknown values',()=>{
 const values=[undefined,null,'',false,0,NaN,'custom','predicate','foreign','reference','project','project-source','unresolved','unknown',{},[]];
 for(const place of placements)for(const field of ['genome','assembly','chrom','contig','domain','coordinateDomain','coordinatePolicy'])for(const value of values){const t={},r={};place(t,r)[field]=value;parity(t,r);}
 for(const record of [undefined,null,false,0,'record',[],[{}]])parity({},record);
 for(const ref of [undefined,null,{}, {reference:null},{reference:{}},{reference:{assembly:'other',contig:'predicate'}},{reference:{assembly:'custom',contig:'other'}}])parity({}, {},state,ref);
 for(const track of [undefined,null,false,1,'track',[]])parity(track,{});
});

test('variant metadata, detailed source conflicts and sparse collections match original',()=>{
 const variants=[undefined,null,{},[],[null],[{}],[{genome:'custom'}],[{genome:'custom',chrom:'predicate'}],[{genome:'foreign',chrom:'predicate'}],[{genome:'custom',chrom:'other'}],[{genome:null,chrom:'predicate'}],Array(2)];
 for(const variantRecords of variants)for(const genome of [undefined,'custom','other',null])for(const chrom of [undefined,'predicate','other',null])parity({},{details:{variantRecords,genome,chrom}});
 parity({scope:{assembly:'custom',coordinateDomain:'reference'}},{anchor:{assembly:'custom',contig:'predicate',domain:'project'},sourceScope:{assembly:'foreign'}});
});

test('deterministic mixed nested declarations preserve exact predicate and inputs',()=>{
 let seed=179;const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const values=[undefined,null,'custom','predicate','reference','project','project-source','unresolved','foreign',false];
 const fields=['assembly','genome','contig','chrom','domain','coordinateDomain','coordinatePolicy'];
 for(let i=0;i<800;i++){const t={},r={};for(let j=0;j<6;j++)placements[next(placements.length)](t,r)[fields[next(fields.length)]]=values[next(values.length)];parity(t,r);}
});

test('eager accessor reads and thrown errors retain original evaluation order',()=>{
 function run(predicate,{conflict=false,throwAt=null}={}){
  const reads=[];
  // Descriptor objects are installed on ordinary scope objects; no observer
  // executes app work or changes an eligibility value after it was read.
  const scope=label=>{const object={};for(const field of ['genome','assembly','chrom','contig','domain','coordinateDomain','coordinatePolicy'])Object.defineProperty(object,field,{get(){reads.push(label+'.'+field);if(throwAt===label+'.'+field)throw Error('fixture getter');return field==='assembly'&&conflict?'foreign':undefined;}});return object;};
  const t=scope('track'),r=scope('record');t.scope=scope('track.scope');r.details={transcriptModel:scope('transcript')};
  let result,error;try{result=predicate(t,r,state,revision);}catch(caught){error=[caught.name,caught.message];}return {reads,result,error};
 }
 for(const options of [{},{conflict:true},{throwAt:'transcript.contig'},{throwAt:'record.domain'}])assert.deepEqual(run(workingEvidenceSource,options),run(originalWorkingEvidenceSource,options));
});

test('real model edit maps eligible source evidence and preserves foreign/unresolved evidence',()=>{
 const tracks=[{id:'genes',kind:'genes',features:[{start:10,end:20,name:'eligible'},{start:30,end:40,name:'foreign',assembly:'other'},{start:45,end:50,name:'unresolved',coordinatePolicy:'unresolved'}]}];
 const loaded=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'predicate',start:0,sequence:'ACGT'.repeat(25),tracks}});
 const before=structuredClone(loaded),edited=applyAction(loaded,{id:'edit',userId:'actor',type:'edit',payload:{start:0,end:0,sequence:'AA'}});
 assert.deepEqual(loaded,before);
 assert.equal(edited.tracks[0].features[0].start,12);assert.equal(edited.tracks[0].features[0].end,22);
 assert.equal(edited.tracks[0].features[0].mappingStatus,'source-evidence-mapped-to-draft');
 assert.strictEqual(edited.tracks[0].features[1],loaded.tracks[0].features[1]);assert.strictEqual(edited.tracks[0].features[2],loaded.tracks[0].features[2]);
});

test('stateful reference getters, proxies and variant getters retain exact observable order',()=>{
 function run(predicate,{mismatchAt=Infinity,throwAt=null,invalidDomain=false}={}){
  const reads=[];let assemblyReads=0;
  const observe=(label,object)=>new Proxy(object,{get(target,key,receiver){
   if(typeof key==='string'){const event=label+'.'+key;reads.push(event);if(event===throwAt)throw Error(event);}
   return Reflect.get(target,key,receiver);
  }});
  const variant=observe('variant',{genome:'custom',chrom:'predicate'});
  const details=observe('details',{genome:'custom',chrom:'predicate',variantRecords:[variant],transcriptModel:observe('transcript',{domain:'reference'})});
  const track=observe('track',{genome:'custom',assembly:'custom',chrom:'predicate',scope:observe('scope',{domain:invalidDomain?'foreign':'project',coordinateDomain:'reference'})});
  const record=observe('record',{assembly:'custom',chrom:'predicate',details,anchor:observe('anchor',{domain:'project-source'})});
  const reference={get assembly(){reads.push('reference.assembly');return ++assemblyReads===mismatchAt?'foreign':'custom';},get contig(){reads.push('reference.contig');return 'predicate';}};
  let result,error;try{result=predicate(track,record,state,{reference});}catch(caught){error=[caught.name,caught.message];}
  return {reads,result,error};
 }
 const cases=[{}, {invalidDomain:true}, ...[1,2,3,4,5,6,7].map(mismatchAt=>({mismatchAt})),
  ...['track.genome','record.contig','details.genome','variant.genome','scope.domain','anchor.coordinateDomain'].map(throwAt=>({throwAt}))];
 for(const options of cases)assert.deepEqual(run(workingEvidenceSource,options),run(originalWorkingEvidenceSource,options),JSON.stringify(options));
});

test('all domain reads occur even after a disallowed earlier domain',()=>{
 function run(predicate){
  const reads=[];const track={domain:'foreign'},record={};
  Object.defineProperty(record,'coordinateDomain',{get(){reads.push('late domain');throw Error('late domain must be read');}});
  let error;try{predicate(track,record,state,revision);}catch(caught){error=caught.message;}
  return {reads,error};
 }
 assert.deepEqual(run(workingEvidenceSource),run(originalWorkingEvidenceSource));
 assert.equal(run(workingEvidenceSource).error,'late domain must be read');
});

test('stateful contig and repeated variant collection reads preserve results and errors',()=>{
 function run(predicate,{contigMismatch=Infinity,contigThrow=Infinity,variantThrow=Infinity,changingVariants=false}={}){
  const reads=[];let contigs=0,variantGets=0,genomeGets=0;
  const variant={get genome(){reads.push('variant.genome');if(++genomeGets===variantThrow)throw Error('variant collection');return 'custom';},get chrom(){reads.push('variant.chrom');return 'predicate';}};
  const details={get variantRecords(){reads.push('variantRecords');variantGets++;return changingVariants&&variantGets===4?[{genome:'foreign',chrom:'predicate'}]:[variant];}};
  const reference={get assembly(){reads.push('reference.assembly');return 'custom';},get contig(){reads.push('reference.contig');if(++contigs===contigThrow)throw Error('contig comparison');return contigs===contigMismatch?'foreign':'predicate';}};
  let result,error;try{result=predicate({assembly:'custom',chrom:'predicate'},{chrom:'predicate',details},state,{reference});}catch(caught){error=[caught.name,caught.message];}
  return {reads,result,error};
 }
 for(const options of [{},{changingVariants:true},{variantThrow:1},{variantThrow:2},...[1,2,3,4].flatMap(n=>[{contigMismatch:n},{contigThrow:n}])]){
  assert.deepEqual(run(workingEvidenceSource,options),run(originalWorkingEvidenceSource,options),JSON.stringify(options));
 }
});
