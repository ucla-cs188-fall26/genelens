import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnnotationProvenance,normalizeAnnotationProvenance} from '../shared/annotation-provenance.js';
import {initialState,applyAction,replay} from '../shared/model.js';
import {scanMotifs} from '../shared/automatic-analysis.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {readFile} from 'node:fs/promises';

test('saved motif annotation keeps bounded source hash and collection lineage through replay',async()=>{
  const source={genome:'custom',chrom:'sequence',start:0,domain:'project',revision:'load',sequence:'GAATTC'};
  const provenance=await createAnnotationProvenance({engine:'biolens-local-1',collection:'restriction-v1',version:'1',motifId:'EcoRI',type:'iupac-exact',strand:'±',background:{A:.3,C:.2,G:.2,T:.3},thresholdPolicy:'Global profile log2-odds threshold 1',source});
  assert.match(provenance.source.sequenceHash,/^[a-f0-9]{64}$/);assert.equal(provenance.source.sequenceLength,6);assert.equal(provenance.source.sequence,undefined);
  const events=[{id:'load',type:'load',payload:{...source,source:'Custom'}},{id:'a',type:'annotation',payload:{start:0,end:6,label:'EcoRI',provenance}}];
  const state=replay(initialState(),events);assert.deepEqual(state.annotations[0].provenance,provenance);
  assert.equal(state.annotations[0].provenance.background.A,.3);assert.match(state.annotations[0].provenance.thresholdPolicy,/threshold 1/);
  const edited=applyAction(state,{id:'edit',type:'edit',payload:{start:1,end:2,sequence:'T'}});assert.deepEqual(edited.annotations[0].provenance,provenance);
});

test('profile annotation retains exact scored strands and statistical lineage through archive export',async()=>{
 const sequence='ACGTACGT',profile=[{A:.7,C:.1,G:.1,T:.1},{A:.1,C:.7,G:.1,T:.1}],scan=scanMotifs(sequence,{motifs:[{id:'declared-test',version:'7',profile,threshold:-10,sourceUrl:'https://example.org/declared-profile'}]}),hit=scan.hits[0];
 const source={genome:'custom',chrom:'sequence',start:0,domain:'project',revision:'load',sourceVersion:'declared-reference-release/2026.1',sequence};
 const provenance=await createAnnotationProvenance({engine:scan.engine,collection:'declared-test-bank',version:'2',motifId:hit.name,profileVersion:hit.profileVersion,profileSource:hit.source,type:hit.type,strand:hit.strand,score:hit.score,pValue:hit.pValue,adjustedPValue:hit.adjustedPValue,strandScores:hit.strandScores,statisticalScope:scan.statisticalScope,scope:scan.scope,significance:scan.significance,background:scan.background,source});
 assert.deepEqual(provenance.strandScores,hit.strandScores);assert.deepEqual(provenance.statisticalScope,scan.statisticalScope);assert.equal(provenance.profileVersion,'7');assert.equal(provenance.pValue,hit.pValue);assert.equal(provenance.adjustedPValue,hit.adjustedPValue);
 const initial=initialState(),events=[{id:'load',type:'load',payload:{...source,source:'Custom'}},{id:'profile-annotation',type:'annotation',payload:{start:hit.start,end:hit.end,label:'Declared profile prediction',provenance}}],state=replay(initial,events);
 const archive=await createProjectArchive({id:'profile-export',initial,state,events,revision:2},{viewedState:state}),roundtrip=JSON.parse(JSON.stringify(archive));await verifyProjectArchive(roundtrip);
 assert.deepEqual(roundtrip.workspace.state.annotations[0].provenance,provenance);assert.equal(roundtrip.workspace.state.annotations[0].provenance.source.sourceVersion,'declared-reference-release/2026.1');assert.deepEqual(normalizeAnnotationProvenance(provenance),provenance);assert.equal(provenance.source.sequence,undefined);
});

test('new optional motif provenance rejects malformed probabilities, strands and family counts',()=>{
 for(const value of [NaN,Infinity,-.1,1.1,'0.5'])for(const field of ['pValue','adjustedPValue'])assert.throws(()=>normalizeAnnotationProvenance({[field]:value}),/probabilit/);
 for(const strandScores of [[null],[{strand:'x'}],[{strand:'+',score:Infinity}],[{strand:'+',pValue:2}],[{strand:'+'},{strand:'+'}],[{strand:'+'},{strand:'-'},{strand:'+'}]])assert.throws(()=>normalizeAnnotationProvenance({strandScores}));
 for(const profileTests of [-1,Infinity,2_000_001,1.5,'2'])assert.throws(()=>normalizeAnnotationProvenance({statisticalScope:{profileTests,outputCapAffectsStatistics:false}}),/scope/);
 assert.throws(()=>normalizeAnnotationProvenance({statisticalScope:{profileTests:2,outputCapAffectsStatistics:'false'}}),/scope/);
 assert.throws(()=>normalizeAnnotationProvenance({profileVersion:{version:'7'}}),/text/);
 for(const sourceVersion of [{release:'1'},['1'],123,'x'.repeat(201)])assert.throws(()=>normalizeAnnotationProvenance({source:{sourceVersion}}),/source identity/);
 assert.deepEqual(normalizeAnnotationProvenance({source:{genome:'custom'}}),{source:{genome:'custom'}});
 assert.deepEqual(normalizeAnnotationProvenance({pValue:0,adjustedPValue:1,strandScores:[{strand:'+',score:0,pValue:0}],statisticalScope:{profileTests:0,outputCapAffectsStatistics:false}}),{pValue:0,adjustedPValue:1,strandScores:[{strand:'+',score:0,pValue:0}],statisticalScope:{profileTests:0,outputCapAffectsStatistics:false}});
});

test('production save-hit callback captures profile and statistical metadata without stale adoption',async()=>{
 const sourceText=await readFile(new URL('../src/AutomaticAnalysis.jsx',import.meta.url),'utf8'),begin=sourceText.indexOf('  async function annotateMotif(item)'),end=sourceText.indexOf('  const select=',begin);assert.ok(begin>=0&&end>begin,'Compile only the actual save-hit callback, not the JSX result tree');const callback=sourceText.slice(begin,end);
 const sequence='ACGT',scan=scanMotifs(sequence,{motifs:[{id:'profile',version:'3',profile:[{A:.7,C:.1,G:.1,T:.1}],threshold:-10}]}),result={source:{genome:'custom',chrom:'sequence',start:0,sourceVersion:'canonical-source-release-7',sequence},motifs:{...scan,collection:{id:'bank',version:'1'},thresholdPolicy:'Declared test threshold'}},item=scan.hits[0],saved=[],errors=[];
 const latestResult={current:result},env={result,latestResult,createAnnotationProvenance,onAnnotate:async value=>saved.push(value),domain:'project',owner:'provenance-test',state:{genome:'custom',chrom:'sequence',start:0},setAnnotationError:value=>{if(value!==null)errors.push(value);}};
 const invoke=Function(...Object.keys(env),callback+';return annotateMotif;')(...Object.values(env));await invoke(item);
 assert.equal(saved.length,1);assert.equal(saved[0].provenance.source.sourceVersion,'canonical-source-release-7');assert.equal(saved[0].provenance.profileVersion,'3');assert.deepEqual(saved[0].provenance.strandScores,item.strandScores);assert.deepEqual(saved[0].provenance.statisticalScope,scan.statisticalScope);
 latestResult.current=null;await invoke(item);assert.equal(saved.length,1);assert.deepEqual(errors,[]);
});
test('provenance strips full sequence and unknown metadata and rejects malformed hashes',async()=>{
  const source={genome:'custom',chrom:'large',start:0,sequence:'A'.repeat(100000),untrustedBlob:'B'.repeat(100000)};
  const value=await createAnnotationProvenance({engine:'test',source,untrusted:source.sequence});
  assert.ok(JSON.stringify(value).length<500);assert.equal(value.source.untrustedBlob,undefined);assert.equal(value.untrusted,undefined);
  assert.throws(()=>normalizeAnnotationProvenance({source:{sequenceHash:'not-a-hash'}}),/SHA-256/);
  assert.throws(()=>normalizeAnnotationProvenance({engine:'A'.repeat(201)}),/200/);
});
