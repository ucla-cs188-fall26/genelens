import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreAutomaticSettings,preserveAutomaticRecovery} from '../shared/local-analysis-preferences.js';
import {importProfileCollection,validatedImportedProfileCollection,runAutomaticAnalysis} from '../shared/automatic-analysis.js';
const defaults={motifs:true,collection:'',orfs:false},bank=()=>({id:'restored-test',version:2026,taxon:9606,label:'Saved test',source:'Declared source',motifs:[{id:'P1',version:3,pfm:{A:[9],C:[0],G:[0],T:[0]},threshold:1}]}),state={sequence:'A',reference:'A',start:0,genome:'custom',chrom:'test'};
test('valid saved profiles restore compatible exact metadata, probabilities and scores once',()=>{
  const imported=importProfileCollection(bank()),raw=' '+JSON.stringify({motifs:true,collection:imported.id,importedCollection:imported,layers:{motifs:{paused:false,runNonce:99}}})+'\n',restored=restoreAutomaticSettings(raw,defaults);
  assert.equal(restored.recovery,null);assert.deepEqual(restored.settings.importedCollection,imported);assert.deepEqual(restored.settings.layers,{motifs:{paused:false}});const result=runAutomaticAnalysis({state,settings:restored.settings});assert.equal(result.motifs.hits[0].profileVersion,'3');assert.equal(result.motifs.hits[0].score,Math.log2(.925/.25));
});
test('legacy malformed metadata and coerced counts are quarantined before rendering, retaining exact original bytes',()=>{
  for(const corrupt of [value=>{value.motifs[0].version={legacy:'invalid'};},value=>{value.label={invalid:'label'};},value=>{value.source=[];},value=>{value.motifs[0].pfm.C[0]=null;},value=>{value.motifs[0].pfm.C[0]=false;}]){
    const imported=importProfileCollection(bank());corrupt(imported);const raw=' \n'+JSON.stringify({motifs:true,collection:imported.id,importedCollection:imported})+'\n ',restored=restoreAutomaticSettings(raw,defaults);
    assert.equal(restored.recovery.raw,raw);assert.equal(restored.recovery.status,'quarantined');assert.equal(restored.settings.importedCollection,undefined);assert.equal(restored.settings.collection,imported.id);assert.equal(restored.settings.motifBankQuarantined,true);const result=runAutomaticAnalysis({state,settings:restored.settings});assert.equal(result.motifs,undefined);assert.equal(result.layerStates.motifs.status,'failed');assert.match(result.layerStates.motifs.reason,/quarantined/);
  }
});
test('an invalid imported bank sharing a bundled ID cannot silently run bundled motifs',()=>{
  const imported=bank();imported.id='restriction-v1';imported.motifs[0].version={invalid:1};const restored=restoreAutomaticSettings(JSON.stringify({motifs:true,collection:'restriction-v1',importedCollection:imported}),defaults),result=runAutomaticAnalysis({state:{...state,sequence:'GAATTC',reference:'GAATTC'},settings:restored.settings});assert.equal(result.motifs,undefined);assert.equal(result.layerStates.motifs.status,'failed');
});
test('protected archive preserves exact bytes and never overwrites another record or silently ignores storage failure',()=>{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},raw=' original \n bytes ';preserveAutomaticRecovery(storage,'archive',raw);assert.equal(values.get('archive'),raw);preserveAutomaticRecovery(storage,'archive',raw);assert.throws(()=>preserveAutomaticRecovery(storage,'archive','different'),/Another saved settings/);assert.equal(values.get('archive'),raw);
  assert.throws(()=>preserveAutomaticRecovery({getItem:()=>null,setItem:()=>{throw new Error('quota failure');}},'archive',raw),/quota failure/);assert.throws(()=>preserveAutomaticRecovery({getItem:()=>null,setItem(){}},'archive',raw),/could not be verified/);
  const valid=restoreAutomaticSettings(JSON.stringify({collection:'restriction-v1',motifs:true}),defaults,raw);assert.equal(valid.recovery.status,'preserved');assert.equal(valid.recovery.raw,raw);assert.equal(valid.settings.collection,'restriction-v1');
});
test('direct worker-style cloned bank validation is content-cached and changed matrices or metadata invalidate it',()=>{
  const value=bank(),first=validatedImportedProfileCollection(value),again=validatedImportedProfileCollection(structuredClone(value));assert.equal(again,first);const changed=structuredClone(value);changed.motifs[0].pfm.A[0]=3;const different=validatedImportedProfileCollection(changed);assert.notEqual(different,first);assert.notEqual(different.motifs[0].profile[0].A,first.motifs[0].profile[0].A);
  value.motifs[0].version={invalid:true};const result=runAutomaticAnalysis({state,settings:{motifs:true,collection:value.id,importedCollection:value}});assert.equal(result.motifs,undefined);assert.equal(result.layerStates.motifs.status,'failed');assert.match(result.layerStates.motifs.reason,/scalar version/);
});
test('cached normalized profiles own immutable matrix snapshots rather than mutable caller arrays',()=>{
  const input={...bank(),id:'normalized-snapshot'};delete input.motifs[0].pfm;input.motifs[0].profile=[{A:.925,C:.025,G:.025,T:.025}];const original=structuredClone(input),first=validatedImportedProfileCollection(input);input.motifs[0].profile[0].A=.625;input.motifs[0].profile[0].C=.325;
  const changed=validatedImportedProfileCollection(input);assert.equal(first.motifs[0].profile[0].A,.925);assert.equal(changed.motifs[0].profile[0].A,.625);assert.equal(validatedImportedProfileCollection(original),first);assert.throws(()=>{first.motifs[0].profile[0].A=.5;},TypeError);
});
test('same bank object cannot bypass direct computation validation after version or count mutation',()=>{
  const input=bank(),settings={motifs:true,collection:input.id,importedCollection:input};assert.equal(runAutomaticAnalysis({state,settings}).motifs.hits.length,1);input.motifs[0].version={invalid:1};assert.equal(runAutomaticAnalysis({state,settings}).layerStates.motifs.status,'failed');input.motifs[0].version=3;input.motifs[0].pfm.C[0]=null;const result=runAutomaticAnalysis({state,settings});assert.equal(result.motifs,undefined);assert.match(result.layerStates.motifs.reason,/Invalid PFM counts/);
});
