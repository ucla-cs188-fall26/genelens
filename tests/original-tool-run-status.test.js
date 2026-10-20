import test from 'node:test';
import assert from 'node:assert/strict';
import {inputHash} from '../shared/analysis-run.js';
import {verifiedOriginalTerminalStatus} from '../src/use-original-tool-run-status.js';

test('fresh original status verifies exact immutable account/workspace/action/provider/module/input/hash and returns lifecycle metadata only',async()=>{
 const manifest={id:'original-request',module:'motif',inputs:{sequence:'ACGT',pattern:'AC'},source:{contig:'original-A'}},identity={actorId:'actor',workspaceId:'workspace',action:'optimization',provider:'local-optimizer',manifest};
 const record={id:manifest.id,userId:identity.actorId,workspaceId:identity.workspaceId,action:identity.action,provider:identity.provider,input:{kind:manifest.module,input:manifest.inputs},inputHash:await inputHash({kind:manifest.module,input:manifest.inputs}),status:'completed',updatedAt:1,output:{mustNotPublish:true},context:{contig:'dispatch-B'}};
 for(const status of ['completed','failed','cancelled'])assert.deepEqual(await verifiedOriginalTerminalStatus({...record,status},identity),{id:manifest.id,status,finishedAt:new Date(1).toISOString()});
 for(const status of ['unknown','running','reserved','queued'])assert.equal(await verifiedOriginalTerminalStatus({...record,status},identity),null);
 for(const change of [{id:'other'},{userId:'other'},{workspaceId:'other'},{action:'research'},{provider:'local-research'},{input:{...record.input,kind:'codon'}},{input:{...record.input,input:{...manifest.inputs,pattern:'GT'}}},{inputHash:'0'.repeat(64)},{input:{kind:manifest.module}},{input:null}])await assert.rejects(verifiedOriginalTerminalStatus({...record,...change},identity),/identity could not be verified/);
 await assert.rejects(verifiedOriginalTerminalStatus(record,{...identity,manifest:{...manifest,inputs:null}}),/identity could not be verified/);
 assert.equal(record.output.mustNotPublish,true);assert.equal(manifest.source.contig,'original-A');
});
