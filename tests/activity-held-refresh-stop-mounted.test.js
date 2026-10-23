import test from 'node:test';
import assert from 'node:assert/strict';
import {useSyncExternalStore} from 'react';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {createWorkspaceJobService} from '../src/workspace-jobs.js';

const button=(f,name)=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name);
test('actual held refresh permits one owned local Stop; late recorded success cannot resume monitoring',async()=>{
 let release,pending;const gate=new Promise(resolve=>release=resolve),requests=[],stops=[],scheduled=[],paused=[];
 const service=createWorkspaceJobService({request:async path=>{requests.push(path);await gate;return path.endsWith('/models')?[{id:'SIMULATED-completed-model',status:'complete'}]:path.endsWith('/computation-policies')?{policies:[],runs:[]}:[];},schedule:(fn,delay)=>{const token={fn,delay};scheduled.push(token);return token;},unschedule:token=>{const i=scheduled.indexOf(token);if(i>=0)scheduled.splice(i,1);},writePaused:(id,value)=>paused.push([id,value])});
 const delegated={...service,stop:id=>{stops.push(id);return service.stop(id);}};
 const useWorkspaceJobs=id=>useSyncExternalStore(listener=>service.subscribe(id,listener),()=>service.snapshot(id));
 try{await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-held',actorId:'a'},{useWorkspaceJobs,workspaceJobs:delegated},async f=>{
  try{
   await f.act(async()=>{pending=button(f,'Refresh activity').props.onClick();});assert.equal(requests.length,4);assert.equal(button(f,'Refresh activity').props.disabled,true);assert.match(text(f.state.tree),/Refreshing activity/);
   assert.equal(button(f,'Stop monitoring').props.disabled,false,'local Stop must remain usable during a stuck status read');
   const stop=button(f,'Stop monitoring').props.onClick;await f.act(async()=>stop());await f.act(async()=>stop());assert.deepEqual(stops,['SIMULATED-held']);assert.deepEqual(paused,[['SIMULATED-held',true]]);assert.equal(service.snapshot('SIMULATED-held').monitoringPaused,true);assert.equal(service.snapshot('SIMULATED-held').status,'paused');assert.equal(button(f,'Stop monitoring').props.disabled,true);
   // Literal repeated refresh is still guarded; Resume deliberately waits for
   // the old read to settle rather than implicitly adopting/restarting it.
   await f.act(async()=>button(f,'Refresh activity').props.onClick());assert.equal(requests.length,4);assert.equal(button(f,'Resume monitoring').props.disabled,true);assert.match(text(f.state.tree),/Monitoring stopped locally/);
   await f.act(async()=>{release();await pending;});assert.equal(service.snapshot('SIMULATED-held').status,'paused');assert.equal(service.snapshot('SIMULATED-held').monitoringPaused,true);assert.equal(service.snapshot('SIMULATED-held').models[0].id,'SIMULATED-completed-model');assert.equal(requests.length,4);assert.deepEqual(scheduled,[]);assert.deepEqual(stops,['SIMULATED-held']);assert.doesNotMatch(text(f.state.tree).replace(/\s+/g,' '),/Monitoring: current/);assert.match(text(f.state.tree),/Monitoring stopped locally/);assert.equal(button(f,'Resume monitoring').props.disabled,false);
   await f.act(async()=>button(f,'Resume monitoring').props.onClick());assert.equal(requests.length,8,'only explicit Resume initiates a new four-list discovery');assert.equal(service.snapshot('SIMULATED-held').status,'current');assert.equal(service.snapshot('SIMULATED-held').monitoringPaused,false);assert.deepEqual(paused,[['SIMULATED-held',true],['SIMULATED-held',false]]);assert.deepEqual(stops,['SIMULATED-held']);
  }finally{await f.act(async()=>{release();await pending;});}
 });}finally{service.dispose();}
});
