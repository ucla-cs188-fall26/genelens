import test from 'node:test';
import assert from 'node:assert/strict';
test('validated genetic-code metadata changes ORFs without invalidating motif scans',()=>{
  const state={sequence:'ATGTGATAA',reference:'ATGTGATAA',start:0,genome:'custom',chrom:'template'},settings={motifs:true,collection:'restriction-v1',orfs:true,orfMinLength:3},cache=new Map();
  const chosen=runAutomaticAnalysis({state,settings},cache),validated=runAutomaticAnalysis({state:{...state,sourceManifest:{validated:true,geneticCode:2}},settings},cache);
  assert.equal(chosen.orfs.candidates.find(x=>x.strand==='+').protein,'M*');assert.equal(validated.orfs.candidates.find(x=>x.strand==='+').protein,'MW*');assert.equal(validated.orfs.codeSelection.source,'validated source metadata');assert.equal(chosen.motifs.hits,validated.motifs.hits);
  const unvalidated=runAutomaticAnalysis({state:{...state,sourceManifest:{validated:false,geneticCode:2}},settings},cache);assert.equal(unvalidated.orfs.geneticCode,1);
  assert.notEqual(localDependencyKey({state,settings}),localDependencyKey({state:{...state,sourceManifest:{validated:true,geneticCode:2}},settings}));
  assert.equal(runAutomaticAnalysis({state:{...state,sourceManifest:{validated:true,geneticCode:999}},settings},cache).orfs.status,'unsupported');
});
import { motifParameters,automaticSource,prepareAnalysisDraft,importProfileCollection,sequenceSummary,scanMotifs,enumerateOrfs,transcriptContext,transcriptModel,localConsequences,guideCandidates,primerCandidates,localDependencyKey,runAutomaticAnalysis,reverseComplement } from '../shared/automatic-analysis.js';
import { reviseSequence } from '../shared/coordinate-model.js';
const stateFor=sequence=>({sequence,reference:sequence,start:100,end:100+sequence.length,genome:'hg38',chrom:'chr1'});
const transcript=(exons=[{start:100,end:109}],strand='+')=>({id:'tx.1',version:'tx.1',exons,cdsStart:exons[0].start,cdsEnd:exons.at(-1).end,strand,geneticCode:1});
test('selection summary preserves IUPAC uncertainty and explicit GC denominator',()=>{
  assert.deepEqual(sequenceSummary('GCANR').gc,2/3);assert.equal(sequenceSummary('GCANR').unknown,2);assert.equal(sequenceSummary('NN').gc,null);
  const result=runAutomaticAnalysis({state:stateFor('AAGCNN'),range:{start:2,end:6}});assert.equal(result.selection.length,4);assert.equal(result.selection.gc,1);assert.equal(result.summary.length,6);
});
test('motifs scan overlaps, both strands, boundaries, palindromes, and unknown coverage',()=>{
  const result=scanMotifs('GAATTCNGAATTC',{motifs:[{id:'EcoRI',pattern:'GAATTC'}],cap:1});
  assert.equal(result.total,2);assert.equal(result.hits[0].strand,'±');assert.equal(result.capped,true);assert.equal(result.coverage.skipped,6);
  assert.equal(scanMotifs('TTT',{motifs:[{id:'a',pattern:'AAA'}]}).hits[0].strand,'-');
  assert.equal(scanMotifs('AAAA',{motifs:[{id:'a',pattern:'AAA'}]}).total,2);
  assert.equal(scanMotifs('N',{motifs:[{id:'n',pattern:'N'}]}).total,0);
});
test('profile scores depend on background and declare conservative significance, not q-values',()=>{
  const motif={id:'p',version:'1',profile:[{A:.7,C:.1,G:.1,T:.1}],threshold:.01};
  const uniform=scanMotifs('A',{motifs:[motif]});const biased=scanMotifs('A',{motifs:[motif],background:{A:.8,C:.05,G:.05,T:.1}});
  assert.equal(uniform.total,1);assert.equal(biased.total,0);assert.match(uniform.significance,/Conservative approximate/);assert.equal(uniform.statisticalScope.qValues,'not calculated');
});
test('ORFs expose overlapping starts, strand, frame and partial ends',()=>{
  const result=enumerateOrfs('ATGATGAAATAA',{minLength:3});assert.equal(result.candidates.filter(x=>x.strand==='+').length,2);assert.equal(result.candidates[0].protein,'MMK*');
  assert.equal(enumerateOrfs('ATGAAA',{minLength:3}).candidates[0].partial,true);
  assert.equal(enumerateOrfs('ATGNNNTAA',{minLength:3}).candidates[0].uncertainEnd,true);
  assert.equal(enumerateOrfs('ATG',{geneticCode:2}).status,'ready');
});
test('transcript CDS crosses exon junction and retains working/source residue identities',()=>{
  const state=stateFor('ATCCCGAAATAA'),tx=transcript([{start:100,end:102},{start:105,end:111}]);
  const result=transcriptContext(state,tx);assert.equal(result.cds,'ATGAAATA');assert.equal(result.protein,'MK');assert.deepEqual(result.residues[0].bases.map(x=>x.source),[100,101,105]);assert.equal(result.incompleteCodon,2);
});
test('negative strand transcript assembles reverse exon order and complement',()=>{
  const state=stateFor('TTACCCTTTCAT'),tx=transcript([{start:100,end:103},{start:106,end:112}],'-');
  const result=transcriptContext(state,tx);assert.equal(result.cds,'ATGAAATAA');assert.equal(result.protein,'MK*');assert.deepEqual(result.residues[0].bases.map(x=>x.source),[111,110,109]);
});
test('inserted CDS bases have stable working identities but no fabricated source coordinates',()=>{
  const state=stateFor('ATGAAATAA'),edit={start:3,end:3,sequence:'CCC'};
  const changed={...state,sequence:'ATGCCCAAATAA',sequenceRevision:reviseSequence(state,edit,'edit1')};
  const result=transcriptContext(changed,transcript());assert.equal(result.protein,'MPK*');assert.deepEqual(result.residues[1].bases.map(x=>x.source),[null,null,null]);assert.ok(result.residues[1].bases.every(x=>x.identity.startsWith('edit1:insert')));
});
test('missing flanks, partial and noncoding transcripts are explicit, never fabricated',()=>{
  assert.equal(transcriptContext(stateFor('ATG'),transcript()).status,'unresolved');
  assert.equal(transcriptContext(stateFor('ATGAAATAA'),{...transcript(),partial:true}).status,'unresolved');
  assert.equal(transcriptContext(stateFor('ATG'),{...transcript(),cdsEnd:100}).status,'noncoding');
  assert.equal(transcriptModel({name:'gene'}),null);
});
test('complete draft combines codon edits and detects frame changes',()=>{
  const state=stateFor('ATGAAATAA'),changed={...state,sequence:'ATGGCATAA'};
  const effect=localConsequences(changed,transcript());assert.equal(effect.changes.length,1);assert.equal(effect.changes[0].after,'GCA');assert.equal(effect.changes[0].afterAminoAcid,'A');
  const edit={start:3,end:3,sequence:'C'};
  assert.equal(localConsequences({...state,sequence:'ATGCAAATAA',sequenceRevision:reviseSequence(state,edit,'e')},transcript()).frameChanged,true);
});
test('guide orientation returns physical guide and PAM intervals on both strands',()=>{
  const sequence='ACGTACGTACGTACGTACGTAGG';const plus=guideCandidates(sequence).candidates.find(x=>x.strand==='+');assert.deepEqual(plus.guide,{start:0,end:20});assert.deepEqual(plus.pamInterval,{start:20,end:23});
  const minus=guideCandidates(reverseComplement(sequence)).candidates.find(x=>x.strand==='-');assert.deepEqual(minus.guide,{start:3,end:23});assert.deepEqual(minus.pamInterval,{start:0,end:3});assert.equal(minus.sequence,plus.sequence);
  assert.equal(guideCandidates(sequence.slice(0,-2)+'AA').total,0);
});
test('primer geometry follows off-center target and reports caps and missing flanks',()=>{
  const result=primerCandidates('ACGT'.repeat(100),{start:40,end:50},{cap:2});assert.equal(result.capped,true);assert.equal(result.candidates.length,2);assert.ok(result.candidates.every(x=>x.forward.end<=40&&x.reverse.start>=50));assert.equal(result.candidates[0].reverse.strand,'-');
  assert.equal(primerCandidates('ACGT'.repeat(100),{start:0,end:20}).status,'insufficient-flanks');
});
test('scientific keys ignore camera, annotations and layout, invalidate relevant inputs',()=>{
  const input={owner:'a',state:stateFor('ACGT'),range:{start:0,end:2},settings:{motifs:true}};const key=localDependencyKey(input);
  assert.equal(key,localDependencyKey({...input,state:{...input.state,view:{center:9},annotations:[{}]},layout:'studio'}));
  assert.notEqual(key,localDependencyKey({...input,state:{...input.state,sequence:'AAAA'}}));assert.notEqual(key,localDependencyKey({...input,owner:'b'}));
});
test('composite transcript retains pinned reference flank provenance and working inserted identities',()=>{
  const state={...stateFor('AAA'),start:103,end:106,analysisReferenceSegments:[{genome:'hg38',chrom:'chr1',start:100,end:103,sequence:'ATG',fetchedAt:'2026-10-08'},{genome:'hg38',chrom:'chr1',start:106,end:109,sequence:'TAA',fetchedAt:'2026-10-08'}]};
  const result=transcriptContext(state,transcript());assert.equal(result.protein,'MK*');assert.equal(result.residues[0].bases[0].working,null);assert.equal(result.residues[1].bases[0].working,0);assert.match(result.input,/Composite/);assert.equal(result.referenceSegments[0].fetchedAt,'2026-10-08');
  assert.equal(transcriptContext(state,{...transcript(),chrom:'chr2'}).status,'unresolved');
});
test('profile import requires version and taxon, normalizes PFM with declared pseudocount',()=>{
  const collection=importProfileCollection({id:'jaspar-subset',version:'2026',taxon:'vertebrates',motifs:[{id:'MA0000.1',version:'1',pfm:{A:[9],C:[0],G:[0],T:[0]},threshold:1}]});
  assert.equal(collection.motifs[0].profile[0].A,.925);assert.equal(scanMotifs('A',{motifs:collection.motifs}).total,1);
  assert.throws(()=>importProfileCollection({id:'x',motifs:[]}));
});
test('selection changes reuse motif scan cache and full-draft motif loss/restoration',()=>{
  const state=stateFor('GAATTC'),settings={motifs:true,collection:'restriction-v1'},cache=new Map();
  const first=runAutomaticAnalysis({state,settings,range:{start:0,end:2}},cache),keys=[...cache.keys()];
  const second=runAutomaticAnalysis({state,settings,range:{start:2,end:3}},cache);assert.deepEqual([...cache.keys()].sort(),keys.slice().sort());assert.strictEqual(first.motifs.hits,second.motifs.hits);
  assert.equal(first.motifs.comparison.changes[0].type,'retained');
  const broken=runAutomaticAnalysis({state:{...state,sequence:'GACTTC'},settings},cache);assert.equal(broken.motifs.comparison.changes[0].type,'lost');
  const unknown=runAutomaticAnalysis({state:{...state,sequence:'GANTTC'},settings},cache);assert.equal(unknown.motifs.comparison.changes[0].type,'not-evaluable');
});
test('reference browsing never reuses working offsets or applies another owner draft',()=>{
  const state=stateFor('AAAA'),reference={genome:'hg38',chrom:'chr2',start:200,end:204,sequence:'GCGC'};
  const source=automaticSource({state,reference,browsingReference:true,range:{start:0,end:3}});
  assert.equal(source.state.sequence,'GCGC');assert.equal(source.domain,'reference');assert.equal(source.range,null);
  const selected=automaticSource({state,reference,browsingReference:true,range:{domain:'reference',assembly:'hg38',contig:'chr2',start:201,end:203}});assert.deepEqual(selected.range,{start:1,end:3});
  assert.equal(automaticSource({state,reference:{...reference,end:205},browsingReference:true}).status,'unavailable');
  assert.equal(automaticSource({state,owner:'b',draft:{owner:'a',genome:'hg38',chrom:'chr1',start:100,sequence:'CCCC'}}).state.sequence,'AAAA');
});
test('intended multi-operation draft uses cumulative text and insertion identities before acknowledgment',()=>{
  const state=stateFor('ATGAAATAA'),first=prepareAnalysisDraft(state,null,{start:3,end:4,sequence:'G'},'d1');
  const second=prepareAnalysisDraft(state,first,{start:4,end:5,sequence:'C'},'d2');
  const source=automaticSource({state,owner:'a',draft:{...second,owner:'a',genome:'hg38',chrom:'chr1',start:100}});
  assert.equal(source.state.sequence,'ATGGCATAA');assert.equal(source.status,'draft');assert.equal(localConsequences(source.state,transcript()).changes[0].after,'GCA');
  const unresolved=automaticSource({state,owner:'a',draft:{sequence:'ATGGCATAA',owner:'a',genome:'hg38',chrom:'chr1',start:100}});assert.equal(transcriptContext(unresolved.state,transcript()).status,'unresolved');
});
test('reference halo detects a motif spanning a loaded tile edge and retains tile source identity',()=>{
  const state={...stateFor('ATTC'),analysisHalo:{left:'GA',right:'CC',partial:false}},settings={motifs:true,collection:'restriction-v1'};
  const result=runAutomaticAnalysis({state,settings,domain:'reference'});assert.equal(result.motifs.hits[0].start,-2);assert.equal(result.motifs.hits[0].end,4);assert.equal(result.source.sequence,'ATTC');assert.equal(result.summary.length,4);assert.equal(result.source.domain,'reference');
});
test('fixed background change invalidates all dependent profile scores, not presentation metadata',()=>{
  const importedCollection={id:'profile-test',version:'1',taxon:'test',motifs:[{id:'p',version:'1',profile:[{A:.7,C:.1,G:.1,T:.1}],threshold:.01}]};
  const input={owner:'a',state:stateFor('A'),settings:{motifs:true,collection:'profile-test',importedCollection,background:{A:.25,C:.25,G:.25,T:.25}}},cache=new Map();
  const first=runAutomaticAnalysis(input,cache),keys=[...cache.keys()];assert.equal(first.motifs.total,1);
  const presentation=runAutomaticAnalysis({...input,state:{...input.state,view:{center:33},annotations:[{}]},layout:'studio'},cache);assert.strictEqual(presentation.motifs.hits,first.motifs.hits);assert.deepEqual([...cache.keys()].sort(),keys.slice().sort());
  const biased={...input,settings:{...input.settings,background:{A:.8,C:.05,G:.05,T:.1}}};
  assert.notEqual(localDependencyKey(input),localDependencyKey(biased));const changed=runAutomaticAnalysis(biased,cache);assert.equal(changed.motifs.total,0);assert.ok(cache.size>keys.length);assert.equal(changed.motifs.comparison.changes.length,0);
  const restored=runAutomaticAnalysis(input,cache);assert.strictEqual(restored.motifs.hits,first.motifs.hits);
});
test('global profile threshold is an explicit override and invalid configuration is rejected',()=>{
  const collection={motifs:[{id:'p',profile:[{A:.7,C:.1,G:.1,T:.1}],threshold:3},{id:'exact',pattern:'A'}]};
  assert.equal(motifParameters({profileThreshold:''},collection).motifs[0].threshold,3);
  const override=motifParameters({profileThreshold:'1'},collection);assert.equal(override.motifs[0].threshold,1);assert.equal(override.motifs[1].threshold,undefined);
  assert.equal(scanMotifs('A',override).hits.filter(hit=>hit.type==='profile-log-odds').length,1);
  assert.throws(()=>motifParameters({background:{A:.3,C:.3,G:.3,T:.3}},collection),/sum to 1/);
  assert.throws(()=>motifParameters({background:{A:0,C:.5,G:.25,T:.25}},collection),/greater than 0/);
  assert.throws(()=>motifParameters({profileThreshold:'nonsense'},collection),/finite log2/);
});
