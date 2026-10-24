import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {createNavigationViewTiming} from '../shared/navigation-view-timing.js';
test('explicit local sample update/export retains unknown stages and emits only current bounded diagnostic data',async()=>{
 let live=true;const timing=createNavigationViewTiming({isCurrent:()=>live,now:()=>100,source:'custom-working'}),view={center:1000,span:24},downloads=[];timing.recordView(view,{span:100});
 await mountedProviderUI('NavigationTimingDiagnostics.jsx',{timing},{download:(...args)=>downloads.push(args)},async f=>{
  assert.deepEqual(downloads,[]);const button=label=>f.find(node=>node.type==='button'&&text(node)===label);
  await f.act(async()=>button('Update local samples').props.onClick());const json=f.find(node=>node.type==='pre');assert.equal(json.props.tabIndex,0);assert.equal(json.props['aria-label'],'Local loading diagnostic samples');assert.match(text(f.state.tree),/Missing stages are not recorded/);assert.equal(JSON.parse(text(json)).samples[0].stages['exact-bases'],null);
  await f.act(async()=>button('Export local diagnostics (JSON)').props.onClick());assert.equal(downloads.length,1);assert.equal(downloads[0][0],'biolens-loading-diagnostics.json');assert.equal(JSON.parse(downloads[0][1]).samples[0].segments.intervalSize,24);assert.equal(downloads[0][1].includes('1000'),false);assert.equal(JSON.parse(downloads[0][1]).longTasks.count,null);
  const old=button('Export local diagnostics (JSON)').props.onClick;live=false;await f.act(async()=>old());assert.equal(downloads.length,1);assert.match(text(f.state.tree),/unavailable for the current session/);
 });timing.dispose();
});
test('new owner hides retained samples before any new local read',async()=>{
 let firstLive=true;const first=createNavigationViewTiming({isCurrent:()=>firstLive}),second=createNavigationViewTiming({isCurrent:()=>true});first.recordView({span:79},{span:80});
 await mountedProviderUI('NavigationTimingDiagnostics.jsx',{timing:first},{download:()=>assert.fail('No export intended')},async f=>{await f.act(async()=>f.find(node=>node.type==='button'&&text(node)==='Update local samples').props.onClick());assert.equal(f.find(node=>node.type==='pre')!==undefined,true);firstLive=false;await f.render({timing:second});assert.equal(f.find(node=>node.type==='pre'),undefined);});first.dispose();second.dispose();
});
