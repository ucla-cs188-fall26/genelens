import test from 'node:test';
import assert from 'node:assert/strict';
import {runPretrainedRecorded} from '../server/pretrained-run.js';
import {initialState,replay} from '../shared/model.js';
import {pretrainedHistory,validatePretrained} from '../shared/pretrained-input.js';
import {createProjectArchive,verifyProjectArchive} from '../shared/project-archive.js';
import {addComputationPolicy} from '../server/computation-policy.js';

function fixture(){const initial=initialState();return {workspace:{id:crypto.randomUUID(),revision:0,initial,state:structuredClone(initial),events:[]},user:{id:'user',name:'Tester'},body:{mode:'chat',prompt:'Explain a gene.',computation:{trigger:'user',requestId:crypto.randomUUID()},requesterApplication:{name:'Browser fixture',sourceTreeSha256:'browser'}},persist:async()=>{}};}
const output={text:'Synthetic fixture response.',model:'HuggingFaceTB/SmolLM2-135M-Instruct',device:'fixture',executionApplication:{name:'Server fixture',sourceTreeSha256:'producer'}};
test('pretrained execution records resolved immutable input, producer/requester provenance and no DNA edits',async()=>{
  const f=fixture(),dna=f.workspace.state.sequence;let calls=0;
  const result=await runPretrainedRecorded({...f,execute:async(id,input)=>{calls++;assert.equal(id,f.workspace.id);assert.deepEqual(input,validatePretrained(f.body));return structuredClone(output);}});
  assert.equal(calls,1);assert.equal(f.workspace.events.length,1);assert.equal(f.workspace.events[0].type,'analysis');assert.equal(f.workspace.events[0].payload.kind,'pretrained');assert.equal(f.workspace.state.sequence,dna);
  assert.equal(result.manifest.id,f.body.computation.requestId);assert.equal(result.manifest.application.sourceTreeSha256,'producer');assert.equal(result.manifest.requesterApplication.sourceTreeSha256,'browser');assert.equal(result.manifest.inputs.temperature,0);assert.equal(result.manifest.inputs.maxTokens,128);assert.deepEqual(result.manifest.inputs.messages,[]);
  f.body.prompt='New unsubmitted text';assert.equal(result.manifest.inputs.prompt,'Explain a gene.');
  assert.equal(pretrainedHistory(replay(f.workspace.initial,f.workspace.events)).length,1);assert.deepEqual(pretrainedHistory(f.workspace.initial),[]);
  const bundle=JSON.parse(JSON.stringify(await createProjectArchive(f.workspace)));assert.equal(await verifyProjectArchive(bundle),true);assert.equal(bundle.archive.replay.executeScientificRequests,false);assert.equal(pretrainedHistory(bundle.workspace.state)[0].manifest.inputHash,result.manifest.inputHash);
});
test('concurrent same-ID requests and later retry execute once and append one deterministic event',async()=>{
  const f=fixture();let calls=0,release;const gate=new Promise(resolve=>release=resolve),execute=async()=>{calls++;await gate;return output;};
  const first=runPretrainedRecorded({...f,execute}),second=runPretrainedRecorded({...f,execute});release();
  const [a,b]=await Promise.all([first,second]);assert.equal(calls,1);assert.equal(a.manifest.id,b.manifest.id);assert.equal(f.workspace.events.length,1);
  const recovered=await runPretrainedRecorded({...f,execute});assert.equal(calls,1);assert.equal(recovered.manifest.id,a.manifest.id);assert.equal(f.workspace.events.length,1);
  await assert.rejects(()=>runPretrainedRecorded({...f,body:{...f.body,prompt:'Different'},execute}),/different input/);assert.equal(calls,1);
});
test('event persistence can recover from the durable output after restart without model execution',async()=>{
  const f=fixture();let durable,calls=0;
  const execute=async()=>{calls++;return output;};
  await assert.rejects(()=>runPretrainedRecorded({...f,execute,persist:async()=>{if(f.workspace.events.length)throw new Error('event save unavailable');durable=structuredClone(f.workspace);}}),/event save unavailable/);
  assert.equal(durable.computationRuns[0].status,'completed');assert.equal(durable.events.length,0);
  await runPretrainedRecorded({...f,workspace:durable,execute});assert.equal(calls,1);assert.equal(durable.events.length,1);assert.equal(durable.events[0].id,`pretrained-${f.body.computation.requestId}`);
});
test('ambiguous execution failure retains unknown identity and rejects retries instead of rerunning',async()=>{
  const f=fixture();let calls=0;const execute=async()=>{calls++;throw new Error('Lost worker outcome');};
  await assert.rejects(()=>runPretrainedRecorded({...f,execute}),/Lost worker/);assert.equal(f.workspace.computationRuns[0].status,'unknown');assert.equal(f.workspace.events.length,0);
  await assert.rejects(()=>runPretrainedRecorded({...f,execute}),/reserved or unknown/);
  await assert.rejects(()=>runPretrainedRecorded({...f,body:{...f.body,computation:{requestId:crypto.randomUUID()}},execute}),/earlier request/);assert.equal(calls,1);
});
test('invalid inputs and policy activation never reserve or execute pretrained inference',async()=>{
  const f=fixture();let calls=0;const execute=async()=>{calls++;return output;};
  await assert.rejects(()=>runPretrainedRecorded({...f,body:{...f.body,prompt:''},execute}),error=>error.status===400);
  await assert.rejects(()=>runPretrainedRecorded({...f,body:{...f.body,computation:{trigger:'policy',policyId:'p'}},execute}),/manual/);
  assert.equal(calls,0);assert.equal(f.workspace.computationRuns,undefined);assert.throws(()=>addComputationPolicy(f.workspace,f.user.id,{action:'pretrained'}),/manual-only/);
});
test('existing unrelated event ID is not overwritten or accepted as the executed result',async()=>{
  const f=fixture();f.workspace.events.push({id:`pretrained-${f.body.computation.requestId}`,type:'analysis',payload:{kind:'other'},userId:f.user.id});
  await assert.rejects(()=>runPretrainedRecorded({...f,execute:async()=>output}),/identity conflicts/);assert.equal(f.workspace.events[0].payload.kind,'other');assert.equal(f.workspace.computationRuns[0].status,'completed');
});
