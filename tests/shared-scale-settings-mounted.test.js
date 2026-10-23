import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';

const tracks=['one','two','three','four'].map((id,index)=>({id:'SIMULATED-shared-'+id,label:'SIMULATED same signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-1',sourceTrack:'SIMULATED-'+id,hubUrl:`https://${id}.example.invalid/hub.txt`,type:'bigWig',kind:'signal',units:index<2?'SIMULATED counts alpha':'SIMULATED counts beta',features:[],scaleLock:[-2,4]}));
const handler='settings.layers.signal-scale';
for(const layout of ['studio','immersive'])for(const control of ['select','minimum','maximum','lock','automatic'])test(`${layout}: shared group ${control} needs an exact original-control destination`,async()=>{
 const before=structuredClone(tracks),calls=[],catalog={workspaceId:'SIMULATED-shared-document',tracks,readOnly:false,isCurrent:()=>true};
 await mountedChrome('EvidenceStatus',{layout,tracks,scaleSettingsCatalog:catalog,onRetry(){assert.fail('Arrival must not retrieve');},onSharedScale:(sources,scale)=>calls.push([sources.map(track=>track.id),scale])},async({all})=>{
  const checkboxes=all.filter(node=>node.type==='input'&&node.props.type==='checkbox'),minimums=all.filter(node=>node.type==='input'&&node.props.type==='number'&&node.props.value==='-1'),maximums=all.filter(node=>node.type==='input'&&node.props.type==='number'&&node.props.value==='1');
  assert.equal(checkboxes.length,4);assert.ok(checkboxes.every(node=>node.props.checked===false));assert.equal(minimums.length,2);assert.equal(maximums.length,2);
  const locks=all.filter(node=>node.type==='button'&&chromeText(node)==='Lock selected tracks together'),automatic=all.filter(node=>node.type==='button'&&chromeText(node)==='Reset selected tracks to automatic');assert.equal(locks.length,2);assert.equal(automatic.length,2);assert.equal(locks[0].props.disabled,true);assert.equal(automatic[0].props.disabled,true);assert.deepEqual(calls,[]);assert.deepEqual(tracks,before);
  const original=control==='select'?checkboxes[1]:control==='minimum'?minimums[0]:control==='maximum'?maximums[0]:control==='lock'?locks[0]:automatic[0];
  const query=`shared signal scale ${control} SIMULATED counts alpha`+(control==='select'?' SIMULATED-shared-two':'');
  const found=searchWorkspaceCommands(query,{evidenceScaleSettingsCatalog:catalog},{[handler]:()=>assert.fail('Search must not apply or select')});
  assert.equal(found.length,1,'one exact shared group/control command, not individual scale or visibility');assert.equal(found[0].id,original.props['data-settings-control'],'registration belongs to SAME original native control');assert.deepEqual(calls,[]);assert.deepEqual(tracks,before);
 });
});
test('original shared validation and explicit callbacks retain selected sources and exact numeric values',async()=>{
 const before=structuredClone(tracks),calls=[];
 await mountedChrome('EvidenceStatus',{tracks,onRetry(){},onSharedScale:(chosen,scale)=>calls.push([chosen.map(track=>track.id),scale])},async({all,render})=>{
  let checkboxes=all.filter(node=>node.type==='input'&&node.props.type==='checkbox');await act(async()=>{checkboxes[0].props.onChange({target:{checked:true}});checkboxes[1].props.onChange({target:{checked:true}});});
  let current=await render({}),numbers=current.filter(node=>node.type==='input'&&node.props.type==='number');await act(async()=>{numbers[0].props.onChange({target:{value:'-3.25'}});numbers[1].props.onChange({target:{value:'7.50'}});});
  current=await render({});await act(async()=>current.find(node=>node.type==='button'&&chromeText(node)==='Lock selected tracks together').props.onClick());assert.deepEqual(calls,[[[tracks[0].id,tracks[1].id],[-3.25,7.5]]]);
  current=await render({});await act(async()=>current.find(node=>node.type==='button'&&chromeText(node)==='Reset selected tracks to automatic').props.onClick());assert.deepEqual(calls,[[[tracks[0].id,tracks[1].id],[-3.25,7.5]],[[tracks[0].id,tracks[1].id],null]]);assert.deepEqual(tracks,before);
  current=await render({readOnly:true});assert.equal(current.filter(node=>node.type==='input'&&node.props.type==='checkbox').length,0,'read-only retains existing mutation-control suppression');
 });
});
