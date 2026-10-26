import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createWorkspaceDurableReads} from '../server/workspace-durable-reads.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';

test('generic durable error does not invent a supplemental conflict from an ID-less legacy record',async()=>{
 const descriptor={memberIds:['u']},workspace={id:'A',members:['u'],conflicts:[{status:'open'}]};
 const service=createWorkspaceDurableReads({session:()=>({token:'t',userId:'u'}),getDatabase:()=>({workspaces:{A:workspace}}),getDescriptor:()=>descriptor,listDescriptors:()=>[descriptor],readWorkspace:async()=>({status:'ready',workspace:structuredClone(workspace),descriptor}),data:value=>value});
 const req=Object.assign(new EventEmitter(),{params:{id:'A'}}),res=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{status(value){this.statusCode=value;return this;},json(value){this.body=value;return this;}}));
 await service.error(req,res,409,'Original error');
 assert.equal(res.statusCode,409);assert.equal(res.body.workspace.conflicts.length,1);
 assert.equal(Object.hasOwn(res.body,'conflict'),false);
});

for(const change of ['actor','membership','descriptor'])for(const mode of ['detail','error']){
 test(`durable ${mode} rechecks ${change} after observation resolution immediately before send`,{timeout:2000},async()=>{
  let auth={token:'original',userId:'u'},descriptor={memberIds:['u'],summary:{id:'A'}};
  const workspace={id:'A',members:['u'],conflicts:[{id:'c',status:'open'}]},db={workspaces:{A:workspace}};
  const req=Object.assign(new EventEmitter(),{params:{id:'A'}}),res=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(value){this.statusCode=value;return this;},json(body){this.body=body;return this;},setHeader(){}}));
  const service=createWorkspaceDurableReads({session:()=>auth,getDatabase:()=>db,getDescriptor:()=>descriptor,listDescriptors:()=>[descriptor],readWorkspace:async()=>({status:'ready',workspace:structuredClone(workspace),descriptor}),data:value=>{
   queueMicrotask(()=>{if(change==='actor')auth={token:'new',userId:'u'};if(change==='membership')db.workspaces.A={...workspace,members:[]};if(change==='descriptor')descriptor={...descriptor};});
   return value;
  }});
  if(mode==='detail'){await service.detail(req,res);assert.equal(res.statusCode,change==='actor'?401:change==='membership'?404:503);assert.equal(Object.hasOwn(res.body,'workspace'),false);assert.equal(Object.hasOwn(res.body,'members'),false);}
  else{await service.error(req,res,409,'Original error',{conflictId:'c'});assert.equal(res.statusCode,409);assert.deepEqual(res.body,{error:'Original error'});}
  assert.equal(req.listenerCount('aborted'),0);assert.equal(res.listenerCount('close'),0);
 });
}
