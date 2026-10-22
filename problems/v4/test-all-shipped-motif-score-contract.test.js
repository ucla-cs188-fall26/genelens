// Explicit software-fidelity contract, OUTSIDE default npm test discovery.
// No network, biological binding claim, benchmark or significance qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort} from 'node:worker_threads';
import {loadJasparVertebrates} from '../../shared/jaspar-library.js';
import {createMotifScanner} from '../../shared/motif-scanner.js';

const BASES = ['A','C','G','T'];
const BACKGROUND = {A:.4,C:.1,G:.2,T:.3};
const EXPECTED_COUNT = 1019;
const EXPECTED_SHA = '4005b5449ba07d9b58495f51143186e7e3959efd0ad670770fbddf57bf941e8f';
const MAX_TRANSITION_VISITS = 4_000_000_000;
const MAX_SCOPE_WINDOWS = 106; // width<=100; sequence is2*width+5.
const DEADLINE_MS = 120_000;
const TERMINATION_MS = 5_000;

function reverseComplement(word) {
  const pairs = {A:'T',C:'G',G:'C',T:'A'};
  let result = '';
  for (let index=word.length-1;index>=0;index--) result += pairs[word[index]];
  return result;
}

function sourceProbabilities(motif) {
  return Array.from({length:motif.width},(_,column)=>{
    let denominator=1;
    for (const base of BASES) denominator += motif.pfm[base][column];
    return Object.fromEntries(BASES.map(base=>[base,(motif.pfm[base][column]+.25)/denominator]));
  });
}

function score(word,probabilities,strand) {
  const complement = {A:'T',C:'G',G:'C',T:'A'};
  const oriented = strand==='+' ? word : reverseComplement(word);
  let result=0;
  for (let column=0;column<probabilities.length;column++) {
    const base=oriented[column];
    result += Math.log2(probabilities[column][base]/BACKGROUND[strand==='+'?base:complement[base]]);
  }
  return result;
}

function declaredFloor(probabilities) {
  const complement={A:'T',C:'G',G:'C',T:'A'};
  return Math.min(...['+','-'].map(strand=>probabilities.reduce((sum,row)=>sum+Math.min(...BASES.map(base=>Math.log2(row[base]/BACKGROUND[strand==='+'?base:complement[base]]))),0)))-1;
}

// Conservative dense-state loop count from ORIGINAL 0.01-bit DP bounds.
// This estimates work BEFORE scanning; never changes/scales production scores.
function workBound(probabilities) {
  const complement={A:'T',C:'G',G:'C',T:'A'};
  let visits=0,overBudget=false;
  for (const strand of ['+','-']) {
    let states=1;
    for (const row of probabilities) {
      const bins=BASES.map(base=>Math.floor(Math.log2(row[base]/BACKGROUND[strand==='+'?base:complement[base]])*100));
      const next=states+Math.max(...bins)-Math.min(...bins);
      if (next>200000) {overBudget=true;break;}
      visits += states*4;
      states=next;
    }
  }
  return {visits,overBudget};
}

function expectedWindows(sequence,probabilities) {
  const result=[];
  for (let start=0;start+probabilities.length<=sequence.length;start++) {
    const word=sequence.slice(start,start+probabilities.length);
    if (/[^ACGT]/.test(word)) continue;
    result.push({start,end:start+probabilities.length,plus:score(word,probabilities,'+'),minus:score(word,probabilities,'-')});
  }
  return result;
}

function close(actual,expected,label) {
  assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-10*Math.max(1,Math.abs(expected)),label);
}

async function verifyAll() {
  const library=await loadJasparVertebrates();
  assert.equal(library.sha256,EXPECTED_SHA);
  assert.equal(library.motifs.length,EXPECTED_COUNT);
  assert.equal(new Set(library.motifs.map(motif=>motif.id)).size,EXPECTED_COUNT);
  const before=JSON.stringify(library.motifs);
  const inventory=library.motifs.map(motif=>{
    assert.equal(motif.supported,motif.width<=100);
    const probabilities=sourceProbabilities(motif);
    probabilities.forEach((row,column)=>BASES.forEach(base=>close(motif.profile[column][base],row[base],motif.id+' source probability')));
    return {motif,probabilities,bound:motif.width<=100?workBound(probabilities):{visits:0,overBudget:false}};
  });
  const visits=inventory.reduce((sum,item)=>sum+item.bound.visits,0);
  parentPort.postMessage({kind:'budget',profiles:EXPECTED_COUNT,transitionVisitsUpperBound:visits,limit:MAX_TRANSITION_VISITS});
  assert.ok(Number.isSafeInteger(visits)&&visits<=MAX_TRANSITION_VISITS,'Aggregate declared DP work budget exceeded BEFORE scanner execution');
  const records=[];
  for (const {motif,probabilities,bound} of inventory) {
    if (motif.width>100) {
      assert.throws(()=>createMotifScanner().scan('ACGT',{motifs:[motif]}),/Invalid bounded motif/);
      records.push({id:motif.id,version:motif.version,width:motif.width,status:'unsupported-width-confirmed'});
      continue;
    }
    const consensus=probabilities.map(row=>BASES.reduce((best,base)=>row[base]>row[best]?base:best,'A')).join('');
    const sequence='AC'+consensus+'N'+reverseComplement(consensus)+'GT';
    const clone={...motif,threshold:declaredFloor(probabilities),pValueThreshold:1};
    const scanner=createMotifScanner();
    if (bound.overBudget) {
      assert.throws(()=>scanner.scan(sequence,{motifs:[clone],background:BACKGROUND,cap:10000}),/bounded score-distribution budget/);
      records.push({id:motif.id,version:motif.version,width:motif.width,status:'unsupported-dp-budget-confirmed'});
      continue;
    }
    const expected=expectedWindows(sequence,probabilities);
    const actual=scanner.scan(sequence,{motifs:[clone],background:BACKGROUND,cap:10000});
    const windows=sequence.length-motif.width+1;
    assert.ok(windows<=MAX_SCOPE_WINDOWS&&sequence.length<=205);
    assert.equal(expected.length,6);
    assert.deepEqual(actual.coverage,{windows,evaluated:expected.length,skipped:windows-expected.length,ambiguityPolicy:'skip any window containing non-ACGT input'});
    assert.equal(actual.statisticalScope.profileTests,expected.length*2);
    assert.equal(actual.scope,'entire supplied sequence');
    assert.equal(actual.total,expected.length);assert.equal(actual.hits.length,expected.length);assert.equal(actual.capped,false);
    actual.hits.forEach((hit,index)=>{
      const oracle=expected[index];
      assert.equal(hit.id,motif.id+':'+oracle.start);assert.equal(hit.name,motif.id);assert.equal(hit.label,motif.name);
      assert.equal(hit.start,oracle.start);assert.equal(hit.end,oracle.end);
      assert.equal(hit.profileVersion,motif.version);assert.equal(hit.source,motif.sourceUrl);
      assert.equal(hit.strand,'±');assert.deepEqual(hit.strands,['+','-']);
      assert.equal(hit.strandScores.length,2);
      close(hit.strandScores[0].score,oracle.plus,motif.id+' plus');
      close(hit.strandScores[1].score,oracle.minus,motif.id+' minus');
      close(hit.score,Math.max(oracle.plus,oracle.minus),motif.id+' best score');
    });
    const capped=scanner.scan(sequence,{motifs:[clone],background:BACKGROUND,cap:1});
    assert.equal(capped.total,actual.total);assert.deepEqual(capped.coverage,actual.coverage);
    assert.deepEqual(capped.statisticalScope,actual.statisticalScope);assert.deepEqual(capped.hits,actual.hits.slice(0,1));assert.equal(capped.capped,true);
    const tooShort=createMotifScanner().scan(sequence.slice(0,motif.width-1),{motifs:[clone],background:BACKGROUND,cap:10000});
    assert.deepEqual(tooShort.coverage,{windows:0,evaluated:0,skipped:0,ambiguityPolicy:'skip any window containing non-ACGT input'});
    assert.equal(tooShort.total,0);assert.equal(tooShort.statisticalScope.profileTests,0);
    records.push({id:motif.id,version:motif.version,width:motif.width,status:'full-width-score-verified',windows,evaluated:expected.length});
    if (records.length%64===0) parentPort.postMessage({kind:'progress',enumerated:records.length});
  }
  assert.equal(records.length,EXPECTED_COUNT);assert.equal(JSON.stringify(library.motifs),before,'Shipped catalogue must remain immutable');
  return {kind:'complete',softwareFidelityOnly:true,biologicalValidation:false,significanceQualification:false,librarySha256:library.sha256,profiles:records.length,verified:records.filter(row=>row.status==='full-width-score-verified').length,unsupported:records.filter(row=>row.status!=='full-width-score-verified'),transitionVisitsUpperBound:visits,records};
}

if (!isMainThread) {
  verifyAll().then(result=>parentPort.postMessage(result)).catch(error=>{throw error;});
} else {
  test('all shipped JASPAR profiles retain full-width score strand coordinate and scope contracts',{timeout:126000},async t=>{
    const worker=new Worker(new URL(import.meta.url));let timer,terminationTimer,messages=0,complete=null;
    try {
      await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('Fixed120s all-shipped software contract deadline exceeded; no retry/extension')),DEADLINE_MS);
        worker.on('message',message=>{
          if (++messages>19||Buffer.byteLength(JSON.stringify(message))>262144) {reject(Error('Bounded worker evidence channel exceeded'));return;}
          if (message.kind==='complete') {if(complete){reject(Error('Duplicate terminal evidence'));return;}complete=message;}
          else t.diagnostic(JSON.stringify(message));
        });
        worker.once('error',reject);
        worker.once('exit',code=>code===0&&complete?resolve():reject(Error('Worker exited without complete original1019 evidence')));
      });
      assert.equal(complete.profiles,EXPECTED_COUNT);assert.equal(complete.verified+complete.unsupported.length,EXPECTED_COUNT);
      t.diagnostic(JSON.stringify(complete));
    } finally {
      clearTimeout(timer);
      try {await Promise.race([worker.terminate(),new Promise((_,reject)=>terminationTimer=setTimeout(()=>reject(Error('Owned worker termination5s uncertain')),TERMINATION_MS))]);}
      finally {clearTimeout(terminationTimer);}
    }
  });
}
