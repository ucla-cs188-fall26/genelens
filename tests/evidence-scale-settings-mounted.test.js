import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';
import {parseEvidenceScaleSettingsId} from '../shared/evidence-scale-settings.js';

const tracks=['one','two'].map((value,index)=>({id:'SIMULATED-scale-'+value,label:'SIMULATED identical signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-v1',catalogId:'SIMULATED-provider',sourceTrack:'SIMULATED-provider',hubUrl:`https://${value}.example.invalid/hub.txt`,sourceSample:'SIMULATED-sample-'+index,type:'bigWig',kind:'signal',units:'SIMULATED declared units',features:[],status:'complete',scaleLock:[-2,4]}));
const fields=[['minimum','input'],['maximum','input'],['lock','button'],['automatic','button']];

for(const layout of ['studio','immersive'])for(const [control,type]of fields)test(`${layout}: original per-source scale ${control} needs its own exact route, not overlay visibility`,async()=>{
 const before=structuredClone(tracks),calls=[],catalog={workspaceId:'SIMULATED-scale-document',tracks,readOnly:false,isCurrent:()=>true},props={tracks,scaleSettingsCatalog:catalog,onRetry(){assert.fail('Arrival must not retrieve');},onCancel(){assert.fail('Arrival must not cancel');},onScale:(track,scale)=>calls.push([track.id,scale]),readOnly:false};
 await mountedChrome('EvidenceStatus',props,async({all})=>{
  const inputs=all.filter(node=>node.type==='input'&&node.props.type==='number');assert.equal(inputs.length,4,'both original minimum/maximum pairs are mounted');
  for(const track of tracks){const minimum=inputs.find(node=>node.props['aria-label']===track.id+' scale minimum'),maximum=inputs.find(node=>node.props['aria-label']===track.id+' scale maximum');assert.ok(minimum);assert.ok(maximum);assert.equal(minimum.props.value,-2);assert.equal(maximum.props.value,4);assert.equal(typeof minimum.props.onChange,'function');assert.equal(typeof maximum.props.onChange,'function');}
  const buttons=all.filter(node=>node.type==='button'&&chromeText(node)===(control==='automatic'?'Automatic scale':'Lock scale'));assert.equal(buttons.length,2,'same-name source actions remain separate originals');
  const original=type==='input'?inputs.find(node=>node.props['aria-label']===tracks[1].id+' scale '+control):buttons[1];assert.equal(original.props.disabled,false);assert.deepEqual(calls,[]);assert.deepEqual(tracks,before);
  const allMatches=searchWorkspaceCommands(`${tracks[1].id} scale ${control}`,{evidenceScaleSettingsCatalog:catalog},{'settings.layers.signal-scale':()=>assert.fail('Search must not apply scale')}),matches=allMatches.filter(row=>!parseEvidenceScaleSettingsId(row.id)?.shared);assert.equal(matches.length,1,'one exact current individual source/control command must be searchable');assert.equal(allMatches.filter(row=>parseEvidenceScaleSettingsId(row.id)?.shared).length,1,'one separate shared-group field also names this member');
  assert.equal(typeof original.props['data-settings-control'],'string','same original field must have exact registration');assert.equal(matches[0].id,original.props['data-settings-control']);
 });
});

for(const layout of ['studio','immersive'])test(`${layout}: existing explicit scale actions and readonly source inspection remain unchanged`,async()=>{
 const calls=[],before=structuredClone(tracks),props={tracks,onRetry(){},onCancel(){},onScale:(track,scale)=>calls.push([track.id,scale])};
 await mountedChrome('EvidenceStatus',props,async({all,render})=>{
  const locks=all.filter(node=>node.type==='button'&&chromeText(node)==='Lock scale'),automatic=all.filter(node=>node.type==='button'&&chromeText(node)==='Automatic scale');
  assert.equal(locks.length,2);await act(async()=>locks[1].props.onClick());assert.deepEqual(calls,[[tracks[1].id,[-2,4]]]);
  const next=await render({});await act(async()=>next.filter(node=>node.type==='button'&&chromeText(node)==='Automatic scale')[1].props.onClick());assert.deepEqual(calls,[[tracks[1].id,[-2,4]],[tracks[1].id,null]]);assert.deepEqual(tracks,before);
  const readonly=await render({readOnly:true});assert.equal(readonly.filter(node=>node.type==='input'&&node.props.type==='number').length,0);assert.equal(readonly.filter(node=>node.type==='button'&&['Lock scale','Automatic scale'].includes(chromeText(node))).length,0);assert.ok(readonly.some(node=>node.type==='button'&&chromeText(node)==='Retry enabled evidence'));assert.deepEqual(tracks,before);
 });
});
