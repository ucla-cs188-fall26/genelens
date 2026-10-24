import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,parseEvidenceScaleSettingsId,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';

// Proposed descriptor presentation API only; existing current-target tests own
// actor/receipt authority. This pure claim is intentionally local and current.
test('same-name long-source scale commands propose concise distinct labels with full explicit provenance fields',()=>{
 const tracks=['A','B'].map(suffix=>({id:'SIMULATED-'+suffix,label:'SIMULATED same name',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:'https://example.invalid/'+'path/'.repeat(1800)+'exact-tail-'+suffix,sourceVersion:'SIMULATED-v1',type:'bigWig',kind:'signal',units:'fixture units',features:[]})),catalog={workspaceId:'SIMULATED',tracks,readOnly:false,isCurrent:()=>true},handlers={[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>assert.fail('Search is not execution')},context={evidenceScaleSettingsCatalog:catalog};
 const all=searchWorkspaceCommands('minimum SIMULATED same name',context,handlers),individual=all.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(individual.length,2);assert.equal(all.length,3,'two original source fields plus one separately declared shared minimum');assert.equal(new Set(individual.map(row=>row.id)).size,2);
 for(const row of individual){const target=currentEvidenceScaleTarget(row.id,catalog);assert.ok(target);assert.equal(target.track,tracks.find(track=>track.id===target.track.id));assert.ok(row.sourcePresentation,'proposed structured disclosure data must exist');assert.ok(Array.isArray(row.sourcePresentation.fields));assert.ok(row.sourcePresentation.fields.some(field=>field.value===target.track.hubUrl),'full9000-character source tail must remain available, not truncated');assert.ok(row.label.includes(target.track.label));assert.equal(row.label.includes('["ucsc"'),false,'raw JSON identity should not be repeated in concise execute labels');}
 assert.equal(new Set(individual.map(row=>row.label)).size,2,'concise naming must preserve same-name source distinction');
 const matches=searchWorkspaceCommands('minimum exact-tail-B',context,handlers),original=matches.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(original.length,1);assert.equal(matches.length,2,'one exact original and one explicitly shared group destination');assert.equal(currentEvidenceScaleTarget(original[0].id,catalog).track,tracks[1]);
});
