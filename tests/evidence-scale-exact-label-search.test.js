import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {prepareEvidenceScaleSettings,currentEvidenceScaleTarget,searchEvidenceScaleSettings} from '../shared/evidence-scale-settings.js';

const handler='settings.layers.signal-scale';
function fixture(){
 const tracks=['one','two'].map(id=>({id:'SIMULATED-'+id,label:'SIMULATED equal signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-v1',sourceTrack:'SIMULATED-'+id,hubUrl:`https://${id}.example.invalid/hub.txt`,type:'bigWig',kind:'signal',units:'SIMULATED counts',features:[],scaleLock:[-2,4]}));
 return {tracks,readOnly:false,isCurrent:()=>true};
}
test('each real current scale descriptor is searchable by its exact displayed label',()=>{
 const catalog=fixture(),before=structuredClone(catalog.tracks),handlers={[handler]:()=>assert.fail('Search must not invoke a command')};
 prepareEvidenceScaleSettings(catalog);
 const initial=searchWorkspaceCommands('SIMULATED',{evidenceScaleSettingsCatalog:catalog},handlers).filter(row=>row.id.startsWith(handler+':'));assert.equal(initial.length,8);
 for(const descriptor of initial){
  assert.ok(descriptor.label.includes(' · '));
  const found=searchWorkspaceCommands(descriptor.label,{evidenceScaleSettingsCatalog:catalog},handlers);
  assert.equal(found.length,1,'exact displayed label must find its original source/control');assert.equal(found[0].id,descriptor.id);assert.equal(found[0].enabled,true);
  assert.equal(currentEvidenceScaleTarget(found[0].id,catalog).id,descriptor.id);
 }
 assert.deepEqual(catalog.tracks,before);
});
test('full source search, bounded counts and retired catalog rejection remain intact',()=>{
 const catalog=fixture(),before=structuredClone(catalog.tracks);
 assert.equal(searchEvidenceScaleSettings('two.example.invalid',catalog,{},1).matching,4);
 const bounded=searchEvidenceScaleSettings('SIMULATED',catalog,{},1);assert.equal(bounded.matching,8);assert.equal(bounded.shown,1);
 catalog.isCurrent=()=>false;assert.deepEqual(searchEvidenceScaleSettings('SIMULATED',catalog,{},1),{rows:[],matching:0,shown:0});assert.deepEqual(catalog.tracks,before);
});
