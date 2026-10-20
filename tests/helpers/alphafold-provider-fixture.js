import {createHash} from 'node:crypto';
import {readAF3ProviderDeclaration} from '../../server/alphafold-provider-readiness.js';

// Generated declarations for tests only, not evidence of real provider access.
export function testAF3Capabilities(){return {schema:'biolens-af3-provider-capabilities/1',provider:{id:'fixture-provider',name:'Generated test provider'},model:{name:'Fixture model',version:null},modelVersionStatus:'unknown',adapterVersion:'biolens-af3-http-jobs/1',input:{dialect:'alphafold3',versions:[1]},entities:['protein','dna','rna'],limits:{maxChains:26,maxTotalResidues:100000,maxResiduesPerChain:{protein:100000,dna:100000,rna:100000}},cancellation:{supported:false},declaration:{source:'Generated fixture; no real provider or access attestation',reviewedAt:'2026-10-20T00:00:00.000Z',accessAndLicense:'operator-confirmed'}};}
export function testAF3ProviderConfiguration(label='original',manifest=testAF3Capabilities()){
 const providerIdentity=createHash('sha256').update(label).digest('hex');
 return {configured:true,providerIdentity,...readAF3ProviderDeclaration({providerIdentity,capabilitiesText:JSON.stringify(manifest)})};
}
