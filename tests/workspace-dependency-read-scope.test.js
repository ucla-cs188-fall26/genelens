import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceDependencyReadScope} from '../shared/workspace-dependency-read-scope.js';
function fixture(){let current=true,history=null,generation=4,work={id:'workspace',owner:'owner',members:['owner','actor'],roles:{actor:'viewer'}};const authority={actorId:'actor',sessionToken:{},isCurrent:()=>current},options={authority,workspaceId:'workspace',historyIndex:null,generation,readWork:()=>work,readHistory:()=>history,readGeneration:()=>generation};return {authority,options,get work(){return work;},setWork:value=>{work=value;},setHistory:value=>{history=value;},nextGeneration:()=>{generation++;},revoke:()=>{current=false;}};}

test('finite dependency scope permits canonical member READ including viewers independently from editing',()=>{
 const f=fixture(),scope=createWorkspaceDependencyReadScope(f.options);assert.ok(scope);assert.deepEqual(Object.keys(scope),['workspaceId','isCurrent']);assert.equal(scope.workspaceId,'workspace');assert.equal(scope.isCurrent(),true);f.setWork({...f.work,roles:{actor:'editor'}});assert.equal(scope.isCurrent(),true);f.setWork({...f.work,roles:{actor:'viewer'}});assert.equal(scope.isCurrent(),true);f.setWork({...f.work,members:['owner']});assert.equal(scope.isCurrent(),false);
});

test('malformed pending unauthenticated replay or foreign workspace cannot create request context',()=>{
 for(const patch of [{workspaceId:'../other'},{workspaceId:''},{workspaceId:'other'},{historyIndex:0},{generation:-1},{authority:null},{authority:{actorId:'actor',sessionToken:{},isCurrent:()=>false}},{readHistory:()=>0},{readGeneration:()=>99},{readWork:()=>({id:'workspace',owner:'actor',members:[]})}]){const f=fixture();assert.equal(createWorkspaceDependencyReadScope({...f.options,...patch}),null);}
});

test('auth session generation history and membership retirement refuse before a React rerender',()=>{
 for(const retire of [f=>f.revoke(),f=>{f.authority.sessionToken={};},f=>{f.authority.actorId='other';},f=>{f.authority.isCurrent=()=>true;},f=>f.nextGeneration(),f=>f.setHistory(0),f=>f.setWork({...f.work,id:'other'}),f=>f.setWork({...f.work,members:[]})]){const f=fixture(),scope=createWorkspaceDependencyReadScope(f.options);assert.ok(scope);retire(f);assert.equal(scope.isCurrent(),false);}
});

test('reentrant current readers cannot create context from authority or workspace retired during qualification',()=>{
 const f=fixture();assert.equal(createWorkspaceDependencyReadScope({...f.options,readWork:()=>{f.revoke();return f.work;}}),null);
 const g=fixture();let calls=0;assert.equal(createWorkspaceDependencyReadScope({...g.options,readWork:()=>{calls++;return calls===1?g.work:{...g.work};}}),null);
 const h=fixture();assert.equal(createWorkspaceDependencyReadScope({...h.options,readGeneration:()=>{h.authority.sessionToken={};return h.options.generation;}}),null);
});

for(const [name,retire] of [['membership',f=>f.setWork({...f.work,members:[]})],['workspace',f=>f.setWork({...f.work,id:'other'})],['history',f=>f.setHistory(0)],['generation',f=>f.nextGeneration()]])test('final authority callback cannot return current '+name+' context after retiring its actual source',()=>{
 const f=fixture();let calls=0;f.authority.isCurrent=()=>{if(++calls===3)retire(f);return true;};assert.equal(createWorkspaceDependencyReadScope(f.options),null,'no external callback may run after final scope verification');
});
