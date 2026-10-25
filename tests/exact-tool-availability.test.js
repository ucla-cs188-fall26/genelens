import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {exactToolAvailability} from '../shared/exact-tool-availability.js';
const current={verified:true,workspaceId:'SIMULATED-exact',historyIndex:null,navigationPending:false,browsingReference:false,viewer:false};

test('current owner and viewer have distinct exact mutation and local inspection choices',()=>{
 const owner=exactToolAvailability(current);assert.equal(owner.mutationAvailability.enabled,true);assert.equal(owner.rangeAvailability.enabled,true);
 const viewer=exactToolAvailability({...current,viewer:true});assert.equal(viewer.mutationAvailability.enabled,false);assert.match(viewer.mutationAvailability.reason,/read-only/);assert.equal(viewer.rangeAvailability.enabled,true);assert.match(viewer.rangeAvailability.notice,/local inspection only/);
 assert.deepEqual(current,{verified:true,workspaceId:'SIMULATED-exact',historyIndex:null,navigationPending:false,browsingReference:false,viewer:false});
});

test('unknown session history navigation and reference context show actual unavailable reasons',()=>{
 for(const [patch,reason]of [[{verified:false},/session/],[{workspaceId:null},/Open a workspace/],[{historyIndex:0},/current revision/],[{navigationPending:true},/navigation/],[{browsingReference:true},/working DNA/],[{viewer:undefined},/not ready/],[{historyIndex:undefined},/not ready/]]){
  const result=exactToolAvailability({...current,...patch});assert.equal(result.mutationAvailability.enabled,false);assert.equal(result.rangeAvailability.enabled,false);assert.match(result.rangeAvailability.reason,reason);assert.equal(result.rangeAvailability.reason,result.mutationAvailability.reason);
 }
 assert.equal(exactToolAvailability().mutationAvailability.enabled,false);
});

test('unrelated background activity and private preparation do not deny current exact tools',()=>{
 assert.deepEqual(exactToolAvailability({...current,busy:'SIMULATED remote analysis',pendingActions:4,draftPending:true}),exactToolAvailability(current));
});

test('actual App display binding requires the current verified actor and forwards actual context',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),expression=source.match(/const exactToolsAvailability=([^;]+);/)?.[1];assert.ok(expression,'actual App availability expression');
 const names=['exactToolAvailability','authPhase','authIdentity','statusIdentity','user','work','historyIndex','navigationPreview','state','viewerProject'];
 const read=Function(...names,'return ('+expression+');');
 const invoke=(changes={})=>{const values={exactToolAvailability,authPhase:'verified',authIdentity:{current:{phase:'verified',userId:'SIMULATED-user'}},statusIdentity:{current:{userId:'SIMULATED-user'}},user:{id:'SIMULATED-user'},work:{id:'SIMULATED-exact'},historyIndex:null,navigationPreview:null,state:{browsingReference:false},viewerProject:false,...changes};return read(...names.map(name=>values[name]));};
 assert.equal(invoke().mutationAvailability.enabled,true);assert.equal(invoke({viewerProject:true}).rangeAvailability.enabled,true);assert.equal(invoke({viewerProject:true}).mutationAvailability.enabled,false);
 for(const changes of [{authPhase:'pending'},{authIdentity:{current:{phase:'pending',userId:'SIMULATED-user'}}},{authIdentity:{current:{phase:'verified',userId:'OTHER'}}},{statusIdentity:{current:{userId:'OTHER'}}},{user:null},{historyIndex:0},{navigationPreview:{}},{state:{browsingReference:true}}])assert.equal(invoke(changes).mutationAvailability.enabled,false);
});
