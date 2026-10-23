import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedChrome} from './helpers/mounted-workspace-chrome.js';
import {signalScaleGroups} from '../shared/shared-signal-scale.js';
import {evidenceSharedScaleRowsForGroup,currentEvidenceScaleTarget} from '../shared/evidence-scale-settings.js';
import {searchWorkspaceCommands} from '../shared/workspace-command-registry.js';

const one={id:'SIMULATED-duplicate',label:'SIMULATED equal signal',source:'UCSC',assembly:'hg38',sourceVersion:'SIMULATED-1',sourceTrack:'SIMULATED-shared',hubUrl:'https://source.example.invalid/short',type:'bigWig',kind:'signal',units:'SIMULATED counts',features:[],scaleLock:[-2,4]},tracks=[one,{...one,sourceVersion:'SIMULATED-2'}];
function fixture(){return {workspaceId:'SIMULATED-ambiguous',tracks,readOnly:false,isCurrent:()=>true};}
test('ambiguous group discovery keeps qualified disabled rows but contributes no presentation registration',()=>{
 const catalog=fixture(),rows=searchWorkspaceCommands('shared signal scale select SIMULATED-duplicate',{evidenceScaleSettingsCatalog:catalog},{'settings.layers.signal-scale':()=>assert.fail('Ambiguous dispatch must not run')});
 assert.equal(rows.length,2);assert.equal(new Set(rows.map(row=>row.label)).size,2);assert.ok(rows.every(row=>!row.enabled&&currentEvidenceScaleTarget(row.id,catalog)===null));
 assert.deepEqual(evidenceSharedScaleRowsForGroup(catalog,signalScaleGroups(tracks)[0]),[],'ambiguous source IDs cannot register a guessed original checkbox');
});
test('actual duplicate original shared checkboxes remain unchanged and have no duplicate settings IDs',async()=>{
 const catalog=fixture(),before=structuredClone(tracks),calls=[];
 await mountedChrome('EvidenceStatus',{tracks,scaleSettingsCatalog:catalog,onRetry(){},onSharedScale:(...args)=>calls.push(args)},({all})=>{
  const checkboxes=all.filter(node=>node.type==='input'&&node.props.type==='checkbox');assert.equal(checkboxes.length,2);assert.ok(checkboxes.every(node=>node.props.checked===false&&node.props.disabled===false));assert.deepEqual(calls,[]);assert.deepEqual(tracks,before);
  assert.equal(checkboxes.filter(node=>node.props['data-settings-control']!==undefined).length,0,'no fake/duplicate exact settings registration for ambiguous originals');
 });
});
