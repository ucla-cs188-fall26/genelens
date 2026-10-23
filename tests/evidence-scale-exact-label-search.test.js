import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {prepareEvidenceScaleSettings,currentEvidenceScaleTarget,searchEvidenceScaleSettings,parseEvidenceScaleSettingsId} from '../shared/evidence-scale-settings.js';

const handler='settings.layers.signal-scale';
function fixture(){
 const tracks=['one','two'].map(id=>({id:'SIMULATED-'+id,label:'SIMULATED equal signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-v1',sourceTrack:'SIMULATED-'+id,hubUrl:`https://${id}.example.invalid/hub.txt`,type:'bigWig',kind:'signal',units:'SIMULATED counts',features:[],scaleLock:[-2,4]}));
 return {tracks,readOnly:false,isCurrent:()=>true};
}
test('each real current scale descriptor is searchable by its exact displayed label',()=>{
 const catalog=fixture(),before=structuredClone(catalog.tracks),handlers={[handler]:()=>assert.fail('Search must not invoke a command')};
 prepareEvidenceScaleSettings(catalog);
 const all=searchWorkspaceCommands('SIMULATED',{evidenceScaleSettingsCatalog:catalog},handlers).filter(row=>row.id.startsWith(handler+':')),initial=all.filter(row=>!parseEvidenceScaleSettingsId(row.id).shared);assert.equal(initial.length,8);assert.equal(all.filter(row=>parseEvidenceScaleSettingsId(row.id).shared).length,6);
 for(const descriptor of initial){
  assert.ok(descriptor.label.includes(' · '));
  const matches=searchWorkspaceCommands(descriptor.label,{evidenceScaleSettingsCatalog:catalog},handlers),found=matches.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(matches.filter(row=>parseEvidenceScaleSettingsId(row.id)?.shared).length,1,'qualified shared group field is a separate destination');assert.equal(matches.filter(row=>row.label===descriptor.label).length,1,'exact displayed button name stays unique');
  assert.equal(found.length,1,'exact displayed label must find its original source/control');assert.equal(found[0].id,descriptor.id);assert.equal(found[0].enabled,true);
  assert.equal(currentEvidenceScaleTarget(found[0].id,catalog).id,descriptor.id);
 }
 assert.deepEqual(catalog.tracks,before);
});
test('full source search, bounded counts and retired catalog rejection remain intact',()=>{
 const catalog=fixture(),before=structuredClone(catalog.tracks);
 const source=searchEvidenceScaleSettings('two.example.invalid',catalog,{},40);assert.equal(source.rows.filter(row=>!parseEvidenceScaleSettingsId(row.id).shared).length,4);assert.equal(source.rows.filter(row=>parseEvidenceScaleSettingsId(row.id).shared).length,5);assert.equal(source.matching,9);
 const bounded=searchEvidenceScaleSettings('SIMULATED',catalog,{},1);assert.equal(bounded.matching,14);assert.equal(bounded.shown,1);
 catalog.isCurrent=()=>false;assert.deepEqual(searchEvidenceScaleSettings('SIMULATED',catalog,{},1),{rows:[],matching:0,shown:0});assert.deepEqual(catalog.tracks,before);
});
