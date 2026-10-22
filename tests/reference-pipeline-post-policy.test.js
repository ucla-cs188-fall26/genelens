import test from 'node:test';
import assert from 'node:assert/strict';
import {referencePipelinePostKind as kind} from '../e2e/helpers/reference-pipeline-post-policy.js';
test('reference fixture admits only exact phase-owned logout, empty guest creation and original navigation events',()=>{
 const owner={phase:'signed-in',workspaceId:'original'},event={id:'view-1',revision:1,type:'view',payload:{center:100,span:72}};
 assert.equal(kind('/api/auth/logout',{},owner),'logout');assert.equal(kind('/api/auth/guest',{}, {...owner,phase:'signed-out'}),'guest');
 for(const type of ['view','browse'])assert.equal(kind('/api/workspaces/original/events',{...event,type},owner),'event');
 for(const [path,body,scope]of [
  ['/api/auth/guest',{},owner],['/api/auth/logout',{}, {...owner,phase:'signed-out'}],['/api/auth/guest',{}, {...owner,phase:'guest'}],
  ['/api/auth/guest',{userId:'original'}, {...owner,phase:'signed-out'}],['/api/auth/logout',{force:true},owner],['/api/auth/guest/extra',{}, {...owner,phase:'signed-out'}],
  ['/api/workspaces/original/events',{...event,type:'load'},owner],['/api/workspaces/original/events',{...event,type:'edit'},owner],['/api/workspaces/guest/events',event,owner],
  ['/api/workspaces/original/events',event,{...owner,phase:'signed-out'}],['/api/workspaces/original/events',event,{...owner,phase:'guest'}],
  ['/api/workspaces/original/events',{...event,revision:null},owner],['/api/workspaces/original/events',{...event,payload:null},owner],
  ['/api/tools/run',{},owner],['/api/workspaces',{},owner],['/api/auth/guest',[], {...owner,phase:'signed-out'}]
 ])assert.equal(kind(path,body,scope),null,`${scope.phase} ${path}`);
});
