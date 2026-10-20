import test from 'node:test';
import assert from 'node:assert/strict';
import {useSyncExternalStore} from 'react';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';

const label=node=>text(node).replace(/\s+/g,' ').trim();
const button=(fixture,name)=>{const node=fixture.find(item=>item.type==='button'&&label(item)===name);assert.ok(node,name);return node;};

test('mounted paused history explains disabled refresh without network, preserves inspection/export, and explicit Resume restores real monitoring',async()=>{
 const monitorRequests=[],detailRequests=[],restored=[],exports=[],errors=[],preferences=new Map();
 const run={id:'original',userId:'actor',workspaceId:'work',action:'optimization',provider:'local-optimizer',status:'completed',createdAt:1,input:{kind:'motif',input:{sequence:'ACGT',pattern:'AC'}},output:{hits:[{start:0,end:2}]}};
 const service=createWorkspaceJobService({request:async(path,body)=>{assert.equal(body,undefined,'monitor must never submit');monitorRequests.push(path);return path.endsWith('/computation-policies')?{runs:[structuredClone(run)]}:[];},readPaused:id=>preferences.get(id),writePaused:(id,value)=>preferences.set(id,value)});
 const useWorkspaceJobs=id=>useSyncExternalStore(listener=>service.subscribe(id,listener),()=>service.snapshot(id));
 const services={useWorkspaceJobs,workspaceJobs:service,api:async(path,body)=>{assert.equal(body,undefined,'explicit inspection must only read');detailRequests.push(path);assert.equal(path,'/workspaces/work/computation-runs/original');return structuredClone(run);},download:(name,data)=>exports.push({name,data})};
 try{
  await service.refresh('work');service.stop('work');monitorRequests.length=0;
  await mountedProviderUI('RecoveredComputationRuns.jsx',{workspaceId:'work',actorId:'actor',action:'optimization',onRestore:record=>restored.push(record),onError:message=>errors.push(message)},services,async history=>{
   assert.equal(button(history,'Refresh recorded status').props.disabled,true);
   assert.match(text(history.state.tree),/Resume monitoring to refresh recorded status/);
   assert.match(text(history.state.tree),/Inspection and export of recorded runs remain available/);
   await history.act(async()=>{await service.ensure('work');await service.refresh('work');});
   assert.deepEqual(monitorRequests,[],'mount, ensure and refresh honor deliberately paused monitor');
   assert.notEqual(button(history,'Inspect recorded output').props.disabled,true);
   assert.notEqual(button(history,'Export immutable run').props.disabled,true);
   await history.act(async()=>{await button(history,'Inspect recorded output').props.onClick();await button(history,'Export immutable run').props.onClick();});
   assert.deepEqual(restored,[run]);assert.deepEqual(JSON.parse(exports[0].data),run);
   assert.equal(detailRequests.length,2,'only deliberate immutable detail reads remain available');
   assert.deepEqual(monitorRequests,[],'inspection/export do not resume automatic polling');
   assert.equal(service.snapshot('work').monitoringPaused,true);assert.equal(preferences.get('work'),true);
   // Mount the real shared monitoring controls separately: the lightweight
   // provider harness replaces nested JSX components, not this actual module.
   await mountedProviderUI('JobMonitoringControls.jsx',{workspaceId:'work'},services,async controls=>{
    assert.equal(button(controls,'Stop monitoring').props.disabled,true);
    assert.equal(button(controls,'Resume monitoring').props.disabled,false);
    await controls.act(async()=>button(controls,'Resume monitoring').props.onClick());
    assert.equal(monitorRequests.length,4,'deliberate Resume runs actual service discovery once');
    assert.equal(service.snapshot('work').monitoringPaused,false);assert.equal(preferences.get('work'),false);
    assert.equal(button(history,'Refresh recorded status').props.disabled,false);
    assert.doesNotMatch(text(history.state.tree),/Resume monitoring to refresh recorded status/);
    await history.act(async()=>button(history,'Refresh recorded status').props.onClick());
    assert.equal(monitorRequests.length,8,'enabled Refresh performs actual service discovery');
    await controls.act(async()=>button(controls,'Stop monitoring').props.onClick());
    assert.equal(button(history,'Refresh recorded status').props.disabled,true);
    await history.act(async()=>service.refresh('work'));
    assert.equal(monitorRequests.length,8,'later Stop again prevents status requests');
   });
   assert.deepEqual(errors,[]);assert.deepEqual(service.snapshot('work').computations,[run]);
  });
 }finally{service.dispose();}
});
