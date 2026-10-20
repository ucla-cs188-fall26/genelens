import test from 'node:test';
import assert from 'node:assert/strict';
import {readAF3ProviderDeclaration,requireAF3ProviderDeclaration,requireUnchangedAF3ProviderDeclaration} from '../server/alphafold-provider-readiness.js';

const providerIdentity='a'.repeat(64);
function manifest(){return {schema:'biolens-af3-provider-capabilities/1',provider:{id:'fixture',name:'Generated fixture only'},model:{name:'Test model',version:null},modelVersionStatus:'unknown',adapterVersion:'biolens-af3-http-jobs/1',input:{dialect:'alphafold3',versions:[1]},entities:['dna'],limits:{maxChains:1,maxTotalResidues:100,maxResiduesPerChain:{dna:100}},cancellation:{supported:false},declaration:{source:'Generated test fixture, not a real provider',reviewedAt:'2026-10-20T00:00:00.000Z',accessAndLicense:'operator-confirmed'}};}
function state(value=manifest(),identity=providerIdentity){return readAF3ProviderDeclaration({providerIdentity:identity,capabilitiesText:JSON.stringify(value)});}

test('missing declarations disable new jobs without throwing during configuration inspection',()=>{
 for(const capabilitiesText of [undefined,null,'']){
  const result=readAF3ProviderDeclaration({providerIdentity,capabilitiesText});
  assert.equal(result.submissionReady,false);assert.equal(result.capabilityStatus,'missing');assert.equal(result.providerContract,null);
  assert.match(result.reason,/export and original-job tracking remain available/);
  assert.throws(()=>requireAF3ProviderDeclaration(result),error=>error.status===503);
 }
});

test('invalid declaration errors are bounded codes and never echo operator text',()=>{
 const secret='private-fixture-secret-not-for-output';
 for(const capabilitiesText of [secret,'{"token":"'+secret+'"}',secret.repeat(2000),true]){
  const result=readAF3ProviderDeclaration({providerIdentity,capabilitiesText});
  assert.equal(result.capabilityStatus,'invalid');assert.equal(result.submissionReady,false);assert.equal(result.manifest,null);
  assert.equal(JSON.stringify(result).includes(secret),false);assert.ok(result.reason.length<500);
 }
});

test('valid declaration without an endpoint remains inspectable but never submission ready',()=>{
 const result=state(manifest(),null);
 assert.equal(result.capabilityStatus,'ready');assert.equal(result.submissionReady,false);assert.equal(result.providerContract,null);
 assert.equal(result.manifest.model.version,null);assert.match(result.capabilityHash,/^[a-f0-9]{64}$/);
 assert.throws(()=>requireAF3ProviderDeclaration(result),error=>error.status===503);
});

test('explicit unknown model version is retained while unverified access stays disabled',()=>{
 const ready=state();assert.equal(ready.submissionReady,true);assert.equal(ready.manifest.model.version,null);assert.equal(ready.manifest.modelVersionStatus,'unknown');
 const unverified=manifest();unverified.declaration.accessAndLicense='unverified';const result=state(unverified);
 assert.equal(result.capabilityStatus,'unverified');assert.equal(result.submissionReady,false);assert.ok(result.providerContract);
 assert.throws(()=>requireAF3ProviderDeclaration(result,result.providerContract),error=>error.status===503);
});

test('new submissions require exact caller-authorized identity and never silently use current configuration',()=>{
 const ready=state(),expected={providerIdentity,providerContractHash:ready.providerContractHash};
 assert.equal(requireAF3ProviderDeclaration(ready,expected),ready.providerContract);
 for(const missing of [undefined,null,{},true])assert.throws(()=>requireAF3ProviderDeclaration(ready,missing),error=>error.status===409);
 for(const patch of [{providerIdentity:undefined},{providerIdentity:'b'.repeat(64)},{providerContractHash:undefined},{providerContractHash:'c'.repeat(64)}])assert.throws(()=>requireAF3ProviderDeclaration(ready,{...expected,...patch}),error=>error.status===409);
});

test('post-persistence checks reject changed contracts or disabled configuration without changing original snapshot',()=>{
 const original=state(),captured=original.providerContract,before=JSON.stringify(captured);
 assert.equal(requireUnchangedAF3ProviderDeclaration(captured,state()).providerContractHash,captured.providerContractHash);
 const modified=manifest();modified.limits.maxTotalResidues=99;modified.limits.maxResiduesPerChain.dna=99;
 assert.throws(()=>requireUnchangedAF3ProviderDeclaration(captured,state(modified)),error=>error.status===409);
 assert.throws(()=>requireUnchangedAF3ProviderDeclaration(captured,state(manifest(),'b'.repeat(64))),error=>error.status===409);
 assert.throws(()=>requireUnchangedAF3ProviderDeclaration(captured,readAF3ProviderDeclaration()),error=>error.status===503);
 assert.throws(()=>requireUnchangedAF3ProviderDeclaration(null,state()),error=>error.status===409);
 assert.equal(JSON.stringify(captured),before);assert.ok(Object.isFrozen(captured.manifest));
});

