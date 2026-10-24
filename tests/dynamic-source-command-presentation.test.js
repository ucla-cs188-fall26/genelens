import test from 'node:test';
import assert from 'node:assert/strict';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {EVIDENCE_SCALE_SETTINGS_HANDLER,parseEvidenceScaleSettingsId,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';
import {overlaySettingsSnapshot,bindOverlaySettingsHandles,currentOverlayTarget} from '../shared/overlay-settings.js';

// Proposed descriptor presentation API only; existing current-target tests own
// actor/receipt authority. This pure claim is intentionally local and current.
test('same-name long-source scale commands propose concise distinct labels with full explicit provenance fields',()=>{
 const tracks=['A','B'].map(suffix=>({id:'SIMULATED-'+suffix,label:'SIMULATED same name',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:'https://example.invalid/'+'path/'.repeat(1800)+'exact-tail-'+suffix,sourceVersion:'SIMULATED-v1',type:'bigWig',kind:'signal',units:'fixture units',features:[]})),catalog={workspaceId:'SIMULATED',tracks,readOnly:false,isCurrent:()=>true},handlers={[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>assert.fail('Search is not execution')},context={evidenceScaleSettingsCatalog:catalog};
 const all=searchWorkspaceCommands('minimum SIMULATED same name',context,handlers),individual=all.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(individual.length,2);assert.equal(all.length,3,'two original source fields plus one separately declared shared minimum');assert.equal(new Set(individual.map(row=>row.id)).size,2);
 for(const row of individual){const target=currentEvidenceScaleTarget(row.id,catalog);assert.ok(target);assert.equal(target.track,tracks.find(track=>track.id===target.track.id));assert.ok(row.sourcePresentation,'proposed structured disclosure data must exist');assert.ok(Array.isArray(row.sourcePresentation.fields));assert.ok(row.sourcePresentation.fields.some(field=>field.value===target.track.hubUrl),'full9000-character source tail must remain available, not truncated');assert.ok(row.label.includes(target.track.label));assert.equal(row.label.includes('["ucsc"'),false,'raw JSON identity should not be repeated in concise execute labels');}
 assert.equal(new Set(individual.map(row=>row.label)).size,2,'concise naming must preserve same-name source distinction');
 const matches=searchWorkspaceCommands('minimum exact-tail-B',context,handlers),original=matches.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(original.length,1);assert.equal(matches.length,2,'one exact original and one explicitly shared group destination');assert.equal(currentEvidenceScaleTarget(original[0].id,catalog).track,tracks[1]);
});

test('full-header qualifiers survive order/scale-only delivery while replaced source handles retire',()=>{
 const tracks=['B','A'].map(id=>({id:'SIMULATED-'+id,label:'Same',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED',hubUrl:'https://example.invalid/'+id,type:'bigWig',units:'fixture',features:[]})),claim={workspaceId:'SIMULATED',tracks,readOnly:false,isCurrent:()=>true},handlers={[EVIDENCE_SCALE_SETTINGS_HANDLER]:()=>{}},rows=()=>searchWorkspaceCommands('minimum Same',{evidenceScaleSettingsCatalog:claim},handlers).filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared),first=rows(),byId=new Map(first.map(row=>[currentEvidenceScaleTarget(row.id,claim).track.id,row]));
 claim.tracks=[...tracks].reverse().map(track=>({...track,scaleLock:[-2,2],features:[{start:0,end:1}]}));
 for(const row of rows()){const source=currentEvidenceScaleTarget(row.id,claim).track,prior=byId.get(source.id);assert.equal(row.id,prior.id);assert.equal(row.label,prior.label);assert.deepEqual(row.sourcePresentation,prior.sourcePresentation);}
 claim.tracks=claim.tracks.map(track=>track.id==='SIMULATED-A'?{...track,hubUrl:'https://example.invalid/replaced-A'}:track);assert.equal(rows().length,0);assert.equal(currentEvidenceScaleTarget(first[0].id,claim),null);
});

test('saved overlay same-name long sources retain full details, checked values and fail-closed currentness without feature reads',()=>{
 let current=true;const tracks=['A','B'].map(id=>({id:'SIMULATED-'+id,label:'Same overlay',source:'UCSC',assembly:'hg38',catalogId:'SIMULATED',hubUrl:'https://example.invalid/'+'long/'.repeat(1800)+'tail-'+id,sourceVersion:'version-'+id,kind:'signal'}));
 for(const track of tracks)Object.defineProperty(track,'features',{get(){throw Error('scientific payload read');}});
 const state={overlays:{'SIMULATED-A':true,'SIMULATED-B':false},tracks},claim={workspaceId:'SIMULATED',state,isCurrent:()=>current};bindOverlaySettingsHandles(claim,overlaySettingsSnapshot(claim.workspaceId,state));const handlers={'settings.layers.overlay':()=>assert.fail('no execution')},context={overlaySettingsCatalog:claim},rows=searchWorkspaceCommands('Same overlay',context,handlers);assert.equal(rows.length,2);assert.equal(new Set(rows.map(row=>row.label)).size,2);
 for(const row of rows){const target=currentOverlayTarget(row.id,claim);assert.ok(target);assert.equal(row.checked,state.overlays[target.key]);assert.ok(row.sourcePresentation.fields.some(field=>field.value===target.track.hubUrl));assert.equal(row.label.includes('https://'),false);}
 const precise=searchWorkspaceCommands('tail-B',{overlaySettingsCatalog:claim},handlers);assert.equal(precise.length,1);assert.equal(currentOverlayTarget(precise[0].id,claim).key,'SIMULATED-B');current=false;assert.equal(searchWorkspaceCommands('Same overlay',context,handlers).length,0);assert.equal(currentOverlayTarget(rows[0].id,claim),null);
});
