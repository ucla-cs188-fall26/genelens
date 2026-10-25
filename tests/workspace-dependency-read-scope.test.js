import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceDependencyReadScope} from '../shared/workspace-dependency-read-scope.js';
function fixture(){let current=true;const authority={actorId:'actor',sessionToken:{},isCurrent:()=>current},workRef={current:{id:'workspace',owner:'owner',members:['owner','actor'],roles:{actor:'viewer'}}},historyRef={current:{historyIndex:null}},generationRef={current:4},authRef={current:{phase:'verified',userId:'actor'}},statusRef={current:{userId:'actor'}},options={authority,workspaceId:'workspace',historyIndex:null,generation:4,workRef,historyRef,generationRef,authRef,statusRef};return {authority,options,get work(){return workRef.current;},setWork:value=>{workRef.current=value;},setHistory:value=>{historyRef.current={historyIndex:value};},nextGeneration:()=>{generationRef.current++;},revoke:()=>{current=false;authRef.current={phase:'pending',userId:null};}};}

test('public member DTO permits viewer READ and actual membership removal retires it',()=>{
 const f=fixture();f.setWork({...f.work,members:[{id:'owner',name:'Owner'},{id:'actor',name:'Reader'}]});
 const scope=createWorkspaceDependencyReadScope(f.options);assert.ok(scope);assert.equal(scope.isCurrent(),true);
 f.setWork({...f.work,members:[{id:'owner',name:'Owner'}]});assert.equal(scope.isCurrent(),false);
});

test('finite dependency scope permits canonical member READ including viewers independently from editing',()=>{
 const f=fixture(),scope=createWorkspaceDependencyReadScope(f.options);assert.ok(scope);assert.deepEqual(Object.keys(scope),['workspaceId','isCurrent']);assert.equal(scope.workspaceId,'workspace');assert.equal(scope.isCurrent(),true);f.setWork({...f.work,roles:{actor:'editor'}});assert.equal(scope.isCurrent(),true);f.setWork({...f.work,roles:{actor:'viewer'}});assert.equal(scope.isCurrent(),true);f.setWork({...f.work,members:['owner']});assert.equal(scope.isCurrent(),false);
});

test('malformed pending unauthenticated replay foreign workspace and callback-only readers cannot create request context',()=>{
 for(const patch of [{workspaceId:'../other'},{workspaceId:''},{workspaceId:'other'},{historyIndex:0},{generation:-1},{authority:null},{authority:{actorId:'actor',sessionToken:{},isCurrent:()=>false}},{historyRef:{current:{historyIndex:0}}},{generationRef:{current:99}},{workRef:{current:{id:'workspace',owner:'actor',members:[]}}},{workRef:undefined,readWork:()=>({id:'workspace',members:['actor']})},{workRef:{get current(){throw Error('Ref accessors cannot be authority');}}}]){const f=fixture();assert.equal(createWorkspaceDependencyReadScope({...f.options,...patch}),null);}
});

test('auth session generation history and membership retirement refuse before a React rerender',()=>{
 for(const retire of [f=>f.revoke(),f=>{f.authority.sessionToken={};},f=>{f.authority.actorId='other';},f=>{f.authority.isCurrent=()=>true;},f=>f.nextGeneration(),f=>f.setHistory(0),f=>f.setWork({...f.work,id:'other'}),f=>f.setWork({...f.work,members:[]})]){const f=fixture(),scope=createWorkspaceDependencyReadScope(f.options);assert.ok(scope);retire(f);assert.equal(scope.isCurrent(),false);}
});

for(const [name,retire] of [['membership',f=>f.setWork({...f.work,members:[]})],['workspace',f=>f.setWork({...f.work,id:'other'})],['history',f=>f.setHistory(0)],['generation',f=>f.nextGeneration()],['actual auth session',f=>f.revoke()],['in-place member removal',f=>{f.work.members.length=0;}],['in-place history change',f=>{f.options.historyRef.current.historyIndex=0;}]])test('final authority callback cannot return current '+name+' context after retiring its actual source',()=>{
 const f=fixture();let calls=0;f.authority.isCurrent=()=>{if(++calls===2)retire(f);return true;};assert.equal(createWorkspaceDependencyReadScope(f.options),null,'no external callback may run after final plain scope verification');
});
