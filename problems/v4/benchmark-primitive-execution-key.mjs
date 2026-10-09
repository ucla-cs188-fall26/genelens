// Isolated serialization experiment, NOT a browser responsiveness acceptance test.
// Run only while the shared browser/timing runner is idle.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {localExecutionKey} from '../../shared/automatic-analysis.js';
import {createPrimitiveExecutionKeyReader} from '../../shared/primitive-execution-key-reader.js';

const sequence='ACGT'.repeat(25000);
const fixture=()=>({owner:'benchmark',domain:'project',state:{sequence,reference:sequence,
  genome:'custom',chrom:'benchmark',start:0,sourceManifest:{validated:true,geneticCode:1},
  sequenceRevision:{segments:[{offset:0,length:sequence.length,referenceStart:0}]}},
  range:{start:0,end:1},transcripts:[],settings:{motifs:true,layers:{motifs:{runNonce:0}}}});
const scenarios=['selection','edit','cold-reader'];
const consumers=['comparison','structured-clone'];
const samplesPerBatch=50,batches=10;
let consumed=0;
function inputsFor(scenario){
  return Array.from({length:samplesPerBatch},(_,index)=>{
    const input=fixture();input.range={start:index,end:index+1};
    if(scenario==='edit')input.state.sequence=sequence.slice(0,index)+'N'+sequence.slice(index+1);
    return input;
  });
}
function measure(inputs,scenario,consumer,candidate){
  const reader=createPrimitiveExecutionKeyReader();
  const samples=[];
  let previous,changes=0;
  for(const input of inputs){
    const start=performance.now();
    const key=candidate
      ?(scenario==='cold-reader'?createPrimitiveExecutionKeyReader():reader).read(input).executionKey
      :localExecutionKey(input);
    // React consumes this value as an exact dependency. Compare consecutive
    // keys inside the timed region so a lazy concatenated string cannot appear
    // cheaper merely by deferring its real comparison cost to the consumer.
    if(key!==previous)changes++;
    // Separate experiment for a key crossing one structured-clone boundary.
    // This includes first-sample string consumption, but not worker scheduling,
    // the full input payload or the result's return journey.
    if(consumer==='structured-clone')consumed+=structuredClone(key).length;
    previous=key;
    samples.push(performance.now()-start);
    consumed+=key.length;
  }
  assert.equal(changes,inputs.length,'Every fixture changes its exact range dependency');
  return {samples,changes,diagnostics:reader.diagnostics()};
}
const results=[];
for(const scenario of scenarios)for(const consumer of consumers){
  const inputs=inputsFor(scenario),reader=createPrimitiveExecutionKeyReader();
  // Byte correctness is checked outside measured regions; none of the timed
  // readers are warmed by this verification. No first samples are discarded.
  for(const input of inputs)assert.equal(reader.read(input).executionKey,localExecutionKey(input));
  const paired=[];
  for(let batch=0;batch<batches;batch++){
    const row={batch,order:batch%2?'candidate-first':'oracle-first'};
    for(const candidate of batch%2?[true,false]:[false,true])row[candidate?'candidate':'oracle']=measure(inputs,scenario,consumer,candidate);
    paired.push(row);
  }
  results.push({scenario,consumer,paired});
}
console.log(JSON.stringify({kind:'isolated-key-serialization-not-browser-acceptance',
  node:process.version,sequenceLength:sequence.length,samplesPerBatch,batches,
  firstSamplesRetained:true,consumed,results}));
