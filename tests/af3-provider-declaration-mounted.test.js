// Actual mounted panel + actual request identity hook. No provider is contacted.
// ALL UNRUN by author; server admission is covered separately by root.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
const manifest={schema:'biolens-af3-provider-capabilities/1',provider:{id:'test',name:'Declared test provider'},model:{name:'AlphaFold3',version:null},modelVersionStatus:'unknown',adapterVersion:'biolens-af3-http-jobs/1',input:{dialect:'alphafold3',versions:[1]},entities:['dna','protein'],limits:{maxChains:3,maxTotalResidues:100,maxResiduesPerChain:{dna:80,protein:60}},cancellation:{supported:true},declaration:{source:'Operator test declaration',reviewedAt:'2026-10-20T00:00:00.000Z',accessAndLicense:'operator-confirmed'}};
const ready=()=>({configured:true,submissionReady:true,capabilityStatus:'ready',providerIdentity:'a'.repeat(64),providerContractHash:'b'.repeat(64),manifest:structuredClone(manifest),cancellationSupported:true,legacyCancellationSupported:true});
async function panel(run,{config=ready(),jobs=[],readOnly=false}={}){
 let current=config;const calls=[],exports=[],begins=[],errors=[];
 const services={begins,api:async(path,body)=>{calls.push({path,body});if(path==='/alphafold/config')return current;if(path.endsWith('/jobs'))return {id:'submitted'};return [];},download:(name,data)=>exports.push({name,data}),workspaceJobs:{ensure(){},async refresh(){}},useWorkspaceJobs:()=>({jobs,similarity:[]})};
 await mountedProviderUI('AlphaFoldPanel.jsx',{work:{id:'w',state:{name:'Input',sequence:'ACGT'},structureEvidence:[]},readOnly,onError:message=>errors.push(message)},services,async f=>{await f.act(async()=>f.find(node=>node.type==='button'&&text(node)==='New prediction').props.onClick());return run({...f,calls,exports,begins,errors,button:name=>f.find(node=>node.type==='button'&&text(node)===name),changeConfig:async value=>{current=value;await f.render({readOnly:true});await f.render({readOnly:false});}});} );
}
test('configured is not ready; offline native export stays available and does not submit',()=>panel(async f=>{
 assert.ok(text(f.find(node=>node.props['aria-label']==='AF3 new submission readiness')).includes('configured; new submissions are not ready'));
 assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);assert.equal(f.button('Export AlphaFold3 JSON').props.disabled,false);
 await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());const exported=JSON.parse(f.exports[0].data);assert.equal(exported.dialect,'alphafold3');assert.equal(exported.version,1);assert.equal(exported.sequences[0].dna.sequence,'ACGT');assert.equal(exported.providerContract,undefined);assert.equal(f.calls.filter(call=>call.body).length,0);
},{config:{...ready(),submissionReady:false,capabilityStatus:'unverified',reason:'Access declaration is unverified.'}}));
test('current declaration renders unknown version/entities/limits/access without inventing verification',()=>panel(async f=>{
 const section=f.find(node=>node.props['aria-label']==='AF3 provider declaration'),details=f.find(node=>typeof node.type==='function'&&node.type.name==='AF3ManifestDetails');
 assert.ok(section);assert.deepEqual(details.props.manifest,manifest);
 // Execute the actual pure presentation function, not a reconstructed string.
 const content=text(details.type(details.props));for(const expected of ['Unknown — operator did not declare a model version','dna, protein','100','80','60','Operator-confirmed','not independent verification'])assert.ok(content.includes(expected),expected);
}));
test('manual submit and policy use the exact same caller envelope with actual submission identity',()=>panel(async f=>{
 const policy=()=>f.find(node=>typeof node.type==='function'&&node.props.action==='alphafold3');
 await f.act(async()=>f.find(node=>node.props.id==='af3-transmission-consent').props.onChange({target:{checked:true}}));
 const expected=policy().props.input;assert.equal(policy().props.consentGranted,true);
 await f.act(async()=>f.button('Submit AlphaFold3 job').props.onClick());
 const submitted=f.calls.find(call=>call.path.endsWith('/jobs')&&call.body);assert.deepEqual(f.begins[0].input,expected);assert.deepEqual({input:submitted.body.input,providerIdentity:submitted.body.providerIdentity,providerContractHash:submitted.body.providerContractHash},expected);assert.ok(submitted.body.computation.requestId);assert.equal(submitted.body.consent,true);
}));
test('contract changes and ABA retire old consent/policy callbacks without replacing user draft or autosubmitting',()=>panel(async f=>{
 await f.act(async()=>f.find(node=>node.props.id==='af-sequence').props.onChange({target:{value:'TTAA'}}));
 const oldPolicy=f.find(node=>typeof node.type==='function'&&node.props.action==='alphafold3');
 await f.act(async()=>{f.find(node=>node.props.id==='af3-transmission-consent').props.onChange({target:{checked:true}});oldPolicy.props.onAuthorization({trigger:'manual-policy',policyId:'old'});});
 await f.changeConfig({...ready(),providerContractHash:'c'.repeat(64)});await f.act(async()=>oldPolicy.props.onAuthorization({policyId:'stale'}));
 assert.equal(f.find(node=>node.props.id==='af3-transmission-consent').props.checked,false);assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);assert.equal(f.find(node=>node.props.id==='af-sequence').props.value,'TTAA');
 await f.changeConfig(ready());await f.act(async()=>oldPolicy.props.onAuthorization({policyId:'stale-ABA'}));assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);assert.equal(f.calls.filter(call=>call.body).length,0);
}));
test('policy authorization submits the same reviewed envelope without a current consent checkbox',()=>panel(async f=>{
 const policy=f.find(node=>typeof node.type==='function'&&node.props.action==='alphafold3'),expected=policy.props.input;
 await f.act(async()=>policy.props.onAuthorization({trigger:'manual-policy',policyId:'reviewed'}));assert.equal(f.button('Submit AlphaFold3 job').props.disabled,false);
 await f.act(async()=>f.button('Submit AlphaFold3 job').props.onClick());assert.deepEqual(f.begins[0].input,expected);assert.equal(f.begins[0].auth.policyId,'reviewed');
}));
test('legacy export uses original stored input and unrecorded metadata; never current declaration',()=>panel(async f=>{
 const job=f.find(node=>node.props['data-af3-job-id']==='legacy');assert.ok(text(job).includes("Provider/model metadata was not recorded for this job. Today's declaration is not substituted."));
 await f.act(async()=>f.button('Export stored job input').props.onClick());const exported=JSON.parse(f.exports[0].data);assert.deepEqual(exported.input,{name:'Original',dialect:'alphafold3',version:1,sequences:[]});assert.equal(exported.providerContract,null);assert.equal(exported.providerMetadataStatus,'unrecorded');
},{jobs:[{id:'legacy',status:'completed',input:{name:'Original',dialect:'alphafold3',version:1,sequences:[]}}]}));
test('recorded job exports its captured declaration, not the current manifest',()=>{
 const providerContract={schema:'biolens-af3-provider-contract/1',providerIdentity:'d'.repeat(64),capabilityHash:'e'.repeat(64),providerContractHash:'f'.repeat(64),declaredAt:'2026-10-19T00:00:00.000Z',manifest:{...structuredClone(manifest),model:{name:'Original model',version:'v-original'},modelVersionStatus:'declared'}};
 return panel(async f=>{const details=f.all(node=>typeof node.type==='function'&&node.type.name==='AF3ManifestDetails');assert.ok(details.some(node=>node.props.manifest.model.version==='v-original'));await f.act(async()=>f.button('Export stored job input').props.onClick());assert.deepEqual(JSON.parse(f.exports[0].data).providerContract,providerContract);},{jobs:[{id:'original',status:'completed',input:{name:'Original'},providerContract}]});
});
test('legacy cancellation stays independent of missing new declaration; captured jobs respect recorded support',()=>panel(async f=>{
 const legacy=f.find(node=>node.props['data-af3-job-id']==='legacy'),captured=f.find(node=>node.props['data-af3-job-id']==='captured');
 assert.equal(legacy.children.find(node=>node?.type==='button'&&text(node).startsWith('Request cancellation')).props.disabled,false);
 assert.equal(captured.children.find(node=>node?.type==='button'&&text(node).startsWith('Request cancellation')).props.disabled,true);
},{config:{configured:true,submissionReady:false,legacyCancellationSupported:true,cancellationSupported:false},jobs:[{id:'legacy',status:'running'},{id:'captured',status:'running',providerContract:{manifest:{...manifest,cancellation:{supported:false}}}}]}));
test('historical replay does not retrieve today declaration and preserves offline export without submission',()=>panel(async f=>{
 assert.equal(f.calls.some(call=>call.path==='/alphafold/config'),false);
 assert.ok(text(f.find(node=>node.props['aria-label']==='AF3 new submission readiness')).includes('not retrieved in historical replay'));
 assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);
 assert.equal(f.all(node=>typeof node.type==='function'&&node.props.action==='alphafold3').length,0);
 await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.equal(JSON.parse(f.exports[0].data).dialect,'alphafold3');assert.equal(f.calls.filter(call=>call.body).length,0);
},{readOnly:true}));
test('malformed imported provider metadata is unavailable safely and raw export stays exact',async()=>{
 const valid={schema:'biolens-af3-provider-contract/1',providerIdentity:'d'.repeat(64),capabilityHash:'e'.repeat(64),providerContractHash:'f'.repeat(64),declaredAt:'2026-10-19T00:00:00.000Z',manifest:structuredClone(manifest)};
 const cases=[true,[],{}, {...valid,manifest:true}, {...valid,declaredAt:{unexpected:'object'}}, {...valid,providerIdentity:{}}, {...valid,declaredAt:'2026-02-30T00:00:00.000Z'}];
 for(const [key,value] of [['schema','future/2'],['adapterVersion','future/2'],['provider',null],['model',[]],['limits',{}],['entities',['dna',{}]],['entities',['dna','dna']],['declaration',{...manifest.declaration,source:'x'.repeat(2001)}],['declaration',{...manifest.declaration,reviewedAt:'not-a-date'}],['model',{name:'x'.repeat(201),version:null}]])cases.push({...valid,manifest:{...structuredClone(manifest),[key]:value}});
 for(const providerContract of cases)await panel(async f=>{
  const job=f.find(node=>node.props['data-af3-job-id']==='malformed');assert.ok(text(job).includes('Recorded provider/model metadata is incomplete or unavailable'));
  assert.equal(f.all(node=>typeof node.type==='function'&&node.type.name==='AF3ManifestDetails').length,1,'Only current declaration is displayed; malformed original never replaced with it');
  await f.act(async()=>f.button('Export stored job input').props.onClick());assert.deepEqual(JSON.parse(f.exports[0].data).providerContract,providerContract);
 },{jobs:[{id:'malformed',status:'completed',input:{name:'Stored'},providerContract}]});
 // The actual pure presentation also refuses malformed configured declarations.
 for(const invalid of [{provider:{name:{not:'text'}}},{...manifest,schema:'future/2'},{...manifest,adapterVersion:'future/2'}])await panel(async f=>{const details=f.find(node=>typeof node.type==='function'&&node.type.name==='AF3ManifestDetails');assert.ok(text(details.type(details.props)).includes('incomplete or unavailable'));assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);assert.equal(f.find(node=>node.props.id==='af3-transmission-consent').props.disabled,true);},{config:{...ready(),manifest:invalid}});
});
test('shared native-input qualification blocks unsupported entities and declared limits without blocking offline JSON',async()=>{
 const cases=[{manifest:{...manifest,entities:['protein'],limits:{maxChains:3,maxTotalResidues:100,maxResiduesPerChain:{protein:60}}},reason:'entity not supported'}, {manifest:{...manifest,limits:{maxChains:3,maxTotalResidues:100,maxResiduesPerChain:{dna:3,protein:60}}},reason:'chain exceeds'}, {manifest:{...manifest,limits:{maxChains:1,maxTotalResidues:100,maxResiduesPerChain:{dna:80,protein:60}}},partners:'[{"type":"protein","sequence":"M"}]',reason:'chain limit'}, {manifest:{...manifest,limits:{maxChains:3,maxTotalResidues:4,maxResiduesPerChain:{dna:4,protein:4}}},partners:'[{"type":"protein","sequence":"M"}]',reason:'total residue limit'}];
 for(const item of cases)await panel(async f=>{
  if(item.partners)await f.act(async()=>f.find(node=>node.props.id==='af-partners').props.onChange({target:{value:item.partners}}));
  assert.ok(text(f.find(node=>node.props['aria-label']==='AF3 input qualification')).includes(item.reason));
  await f.act(async()=>f.find(node=>node.props.id==='af3-transmission-consent').props.onChange({target:{checked:true}}));
  assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true);assert.equal(f.find(node=>typeof node.type==='function'&&node.props.action==='alphafold3').props.consentGranted,false);
  await f.act(async()=>f.button('Export AlphaFold3 JSON').props.onClick());assert.equal(JSON.parse(f.exports[0].data).dialect,'alphafold3');assert.equal(f.calls.filter(call=>call.body).length,0);
 },{config:{...ready(),manifest:item.manifest}});
});
test('malformed or oversized configuration reason uses bounded neutral copy without changing consent or drafts',async()=>{
 for(const reason of [{unexpected:'object'},['unexpected-array'],'x'.repeat(2001)])await panel(async f=>{
  const provider=f.find(node=>node.props['aria-label']==='AF3 provider declaration');
  assert.ok(text(provider).includes('Backend declaration details are unavailable. Offline preparation and export remain available.'));
  assert.equal(f.button('Submit AlphaFold3 job').props.disabled,true,'Malformed explanatory copy never supplies consent');
  assert.equal(f.find(node=>node.props.id==='af-sequence').props.value,'ACGT');assert.equal(f.find(node=>node.props.id==='af3-transmission-consent').props.checked,false);assert.equal(f.calls.filter(call=>call.body).length,0);
  await f.act(async()=>f.find(node=>node.props.id==='af3-transmission-consent').props.onChange({target:{checked:true}}));
  assert.equal(f.button('Submit AlphaFold3 job').props.disabled,false,'Presentation fallback does not redefine valid server readiness');
 },{config:{...ready(),reason}});
});
