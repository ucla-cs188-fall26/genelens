import test from 'node:test';
import assert from 'node:assert/strict';
import {createMotifScanner} from '../shared/motif-scanner.js';
import {profileScoreDistribution,profileWeights} from '../shared/motif-statistics.js';
import {loadJasparVertebrates} from '../shared/jaspar-library.js';
import {JASPAR_PRESET} from '../shared/jaspar-core-preset.js';
const background={A:.4,C:.1,G:.2,T:.3};
const profile=[{A:.6,C:.1,G:.2,T:.1},{A:.05,C:.7,G:.2,T:.05},{A:.1,C:.2,G:.1,T:.6}];
const options={motifs:[{id:'test',profile,threshold:-100},{id:'restriction',pattern:'GAATTC'}],background};
function scientific(result){const {incremental,...rest}=result;return rest;}
test('discrete null upper tail conservatively bounds exhaustive exact probabilities',()=>{
  const distribution=profileScoreDistribution(profile,background),weights=profileWeights(profile,background),words=[];
  for(const a of 'ACGT')for(const b of 'ACGT')for(const c of 'ACGT')words.push({score:weights[0][a]+weights[1][b]+weights[2][c],p:background[a]*background[b]*background[c]});
  for(const word of words){const exact=words.filter(other=>other.score>=word.score-1e-10).reduce((sum,other)=>sum+other.p,0),bound=distribution.upperTail(word.score);assert.ok(bound>=exact-1e-12);assert.ok(bound<=1);assert.ok(bound-exact<.025);}
});
test('edit-local substitutions, indels, ambiguity, boundaries, and restores equal full rescans',()=>{
  const scanner=createMotifScanner();let seed=47,sequence='ACGTGAATTC'.repeat(10);scanner.scan(sequence,options);
  for(let step=0;step<100;step++){seed=(seed*1664525+1013904223)>>>0;const start=seed%(sequence.length+1),deleteCount=step%3,insert=['A','NG',''][step%3];sequence=sequence.slice(0,start)+insert+sequence.slice(start+deleteCount);const actual=scanner.scan(sequence,options),expected=createMotifScanner().scan(sequence,options);assert.deepEqual(scientific(actual),scientific(expected));assert.equal(actual.incremental.mode,'edit-local');}
});
test('single base edits reuse fixed-width flanks; changed settings invalidate all scores',()=>{
  const scanner=createMotifScanner(),sequence='ACGT'.repeat(100);scanner.scan(sequence,options);const next=scanner.scan(sequence.slice(0,200)+'T'+sequence.slice(201),options);assert.ok(next.incremental.rescannedWindows<=9);assert.ok(next.incremental.reusedWindows>700);
  const changed=scanner.scan(sequence,{...options,background:{A:.25,C:.25,G:.25,T:.25}});assert.equal(changed.incremental.mode,'full');assert.equal(changed.incremental.reusedWindows,0);
});
test('caps do not affect tested family, total, or significance; ambiguity excludes tests',()=>{
  const scan=createMotifScanner(),full=scan.scan('ACGTNNACGTACGT',options),capped=scan.scan('ACGTNNACGTACGT',{...options,cap:1});assert.equal(capped.total,full.total);assert.deepEqual(capped.statisticalScope,full.statisticalScope);assert.deepEqual(capped.hits,full.hits.slice(0,1));assert.ok(capped.capped);assert.equal(full.statisticalScope.profileTests,16);
  for(const hit of full.hits)for(const strand of hit.strandScores)if(strand.pValue!=null)assert.equal(strand.adjustedPValue,Math.min(1,strand.pValue*16));
});
test('full pinned JASPAR vertebrate collection is checksum verified and all presets exist',async()=>{
  const library=await loadJasparVertebrates();assert.equal(library.motifs.length,1019);assert.equal(library.version,'2026');assert.equal(library.sha256,'4005b5449ba07d9b58495f51143186e7e3959efd0ad670770fbddf57bf941e8f');for(const preset of JASPAR_PRESET)assert.ok(library.motifs.some(motif=>motif.id===preset.id));for(const motif of library.motifs)for(const row of motif.profile)assert.ok(Math.abs(Object.values(row).reduce((a,b)=>a+b,0)-1)<1e-12);
});
test('selected batch budget rejects excessive work rather than claiming full collection absence',()=>{assert.throws(()=>createMotifScanner().scan('A'.repeat(100000),{motifs:Array.from({length:11},(_,i)=>({id:String(i),pattern:'A'}))}),/1,000,000/);});
test('score-threshold short circuit preserves retained strand tails and full family denominator',()=>{
  const sequence='ACGT'.repeat(20),all=createMotifScanner().scan(sequence,{...options,motifs:[{id:'p',profile,threshold:-100}]}),limited=createMotifScanner().scan(sequence,{...options,motifs:[{id:'p',profile,threshold:0}]});
  assert.deepEqual(all.statisticalScope,limited.statisticalScope);
  for(const hit of limited.hits){const baseline=all.hits.find(item=>item.start===hit.start);for(const strand of hit.strandScores){assert.ok(strand.score>=0);assert.deepEqual(strand,baseline.strandScores.find(item=>item.strand===strand.strand));}}
  assert.equal(limited.total,all.hits.filter(hit=>hit.strandScores.some(strand=>strand.score>=0)).length);
});
