import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';

const empty={models:[],jobs:[],similarity:[],computations:[]},record={id:'SIMULATED-original',baseModel:'SIMULATED original model',status:'complete'};
const button=(f,name)=>f.find(node=>node.type==='button'&&text(node).replace(/\s+/g,' ').trim()===name);
function services(snapshot,calls){return {useWorkspaceJobs:()=>snapshot,workspaceJobs:{refresh:id=>calls.push(['refresh',id]),stop:id=>calls.push(['stop',id]),resumeWorkspace:id=>calls.push(['resume',id])}};}
for(const [name,snapshot,message]of [
 ['idle empty is unconfirmed',{...empty,status:'idle'},/Job discovery has not been confirmed/],
 ['successful empty is bounded to last snapshot',{...empty,status:'current'},/No jobs in the last successful current-workspace monitor snapshot/],
 ['local pause does not imply no remote jobs',{...empty,status:'paused',monitoringPaused:true},/No cached job records.*remote jobs may still exist or continue/],
 ['unknown pause does not invent a user/history cause',{...empty,status:'paused',monitoringPaused:false},/pause reason is unavailable/],
 ['failed empty is unknown',{...empty,status:'retrying',error:'SIMULATED offline'},/failed discovery is not proof of no jobs/],
])test(`actual Activity: ${name}`,async()=>{
 const calls=[];await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a'},services(snapshot,calls),async f=>{assert.deepEqual(calls,[],'opening never reads or starts monitoring');assert.match(text(f.state.tree).replace(/\s+/g,' '),message);});
});
test('explicit historical context blocks literal monitor actions and labels cached live records, not historical jobs',async()=>{
 const calls=[],snapshot={...empty,status:'current',models:[record]};
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a',historical:true,readOnly:false},services(snapshot,calls),async f=>{
  assert.match(text(f.state.tree),/SIMULATED original model/);assert.equal(button(f,'Refresh activity').props.disabled,true);assert.equal(button(f,'Resume monitoring').props.disabled,true);assert.equal(button(f,'Stop monitoring').props.disabled,true);
  await f.act(async()=>{button(f,'Refresh activity').props.onClick();button(f,'Resume monitoring').props.onClick();button(f,'Stop monitoring').props.onClick();});assert.deepEqual(calls,[]);
  assert.match(text(f.state.tree).replace(/\s+/g,' '),/Historical DNA view.*cached live workspace observations.*not jobs at the historical revision/);assert.doesNotMatch(text(f.state.tree).replace(/\s+/g,' '),/Monitoring: current/);
  await f.render({historical:false,readOnly:true});assert.equal(button(f,'Refresh activity').props.disabled,false,'viewer readOnly is not historical suspension');await f.act(async()=>button(f,'Refresh activity').props.onClick());assert.deepEqual(calls,[['refresh','SIMULATED-work']]);
 });
});
test('history entry and exit retire captured live monitor callbacks; old callbacks cannot revive on ABA',async()=>{
 const calls=[];await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a'},services({...empty,status:'current'},calls),async f=>{
  const old=['Refresh activity','Resume monitoring','Stop monitoring'].map(name=>button(f,name).props.onClick);await f.render({historical:true});await f.act(async()=>{for(const invoke of old)await invoke();});assert.deepEqual(calls,[],'retired live controls must not consult service');
  await f.render({historical:false});await f.act(async()=>{for(const invoke of old)await invoke();});assert.deepEqual(calls,[],'same live context values do not revive old owner');
 });
});
test('historical entry hides held refresh completion feedback without changing retained original data',async()=>{
 let release,pending;const gate=new Promise(resolve=>release=resolve),calls=[],snapshot={...empty,status:'current',models:[record]},before=structuredClone(snapshot),service=services(snapshot,calls);service.workspaceJobs.refresh=id=>{calls.push(['refresh',id]);return gate;};
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a'},service,async f=>{
  try{await f.act(async()=>{pending=button(f,'Refresh activity').props.onClick();});await f.render({historical:true});await f.act(async()=>{release();await pending;});assert.deepEqual(calls,[['refresh','SIMULATED-work']]);assert.doesNotMatch(text(f.state.tree),/Requested action finished/);assert.match(text(f.state.tree),/SIMULATED original model/);assert.deepEqual(snapshot,before);assert.equal(button(f,'Resume monitoring').props.disabled,true);
  }finally{await f.act(async()=>{release();await pending;});}
 });
});
test('failed refresh retains original rows and user pause remains distinct from simultaneous historical pause',async()=>{
 const calls=[],snapshot={...empty,status:'paused',monitoringPaused:true,error:'SIMULATED recorded read failure',models:[record]},before=structuredClone(snapshot);
 await mountedProviderUI('ActivityPanel.jsx',{workspaceId:'SIMULATED-work',actorId:'a',historical:true,canCancel:()=>true,onRequestCancellation:ref=>calls.push(['cancel',ref])},services(snapshot,calls),async f=>{
  const content=text(f.state.tree).replace(/\s+/g,' ');assert.match(content,/SIMULATED original model/);assert.match(content,/Activity refresh failed.*Previously recorded jobs may be stale/);assert.match(content,/Monitoring stopped locally/);assert.match(content,/Historical DNA view/);assert.doesNotMatch(content,/No jobs in the last successful/);assert.equal(button(f,'Request cancellation of SIMULATED original model'),undefined);assert.deepEqual(snapshot,before);assert.deepEqual(calls,[]);
 });
});
