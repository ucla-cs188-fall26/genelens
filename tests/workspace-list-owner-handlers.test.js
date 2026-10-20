import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkspaceListController} from '../src/workspace-list-controller.js';
function fixture(){
 const pending=[],published=[],errors=[],env={user:{id:'u'},statusIdentity:{current:{userId:'u'}},workspaceListRequest:{current:null},api:path=>new Promise((resolve,reject)=>pending.push({path,resolve,reject})),setWorkspaces:list=>published.push(list),fail:message=>errors.push(message)};
 let handlers=createWorkspaceListController(env);return {env,get handlers(){return handlers;},rerender(){handlers=createWorkspaceListController(env);},pending,published,errors};
}
test('actual canonical list helper publishes latest issued post-create snapshot despite reversed GET completions',async()=>{
 const f=fixture(),old=f.handlers.fetchWorkspaceList('u'),fresh=f.handlers.fetchWorkspaceList('u');assert.deepEqual(f.pending.map(r=>r.path),['/workspaces','/workspaces']);const complete=[{id:'A'},{id:'new-created'}];
 f.pending[1].resolve(complete);await fresh;f.pending[0].resolve([{id:'A'}]);await old;assert.deepEqual(f.published,[complete]);assert.deepEqual(f.errors,[]);
});
test('actual zero-argument refresh ignores React focus event and suppresses old actor request/error',async()=>{
 const f=fixture(),old=f.handlers.refreshList({type:'focus'});assert.equal(f.pending[0].path,'/workspaces');f.env.statusIdentity.current.userId='new';f.pending[0].reject(Error('old list failure'));await old;assert.deepEqual(f.errors,[]);assert.deepEqual(f.published,[]);
 await f.handlers.fetchWorkspaceList('u');assert.equal(f.pending.length,1,'Old actor cannot dispatch a new GET');f.env.user={id:'new'};f.rerender();const current=f.handlers.refreshList({type:'focus'});f.pending[1].resolve([{id:'new-account-doc'}]);await current;assert.deepEqual(f.published,[[{id:'new-account-doc'}]]);
});

test('render factories share canonical request identity but retain their captured actor',async()=>{
 const f=fixture(),old=f.handlers;f.env.statusIdentity.current.userId='new';f.env.user={id:'new'};f.rerender();await old.refreshList();assert.equal(f.pending.length,0);
 const request=f.handlers.refreshList();assert.equal(f.pending.length,1);f.pending[0].resolve([{id:'new'}]);await request;assert.deepEqual(f.published,[[{id:'new'}]]);
});
test('App constructs list owner before auth using existing refs and no replacement state',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),at=source.indexOf('const {fetchWorkspaceList,refreshList}=createWorkspaceListController(');
 assert.ok(at>=0&&at<source.indexOf('=createWorkspaceNavigation(')&&at<source.indexOf('const {retireAuthWorkspace,'));assert.match(source.slice(at),/^const \{fetchWorkspaceList,refreshList\}=createWorkspaceListController\(\{user,statusIdentity,workspaceListRequest,api,setWorkspaces,fail\}\);/);
});
test('actual canonical list error policy preserves owned helper rejection and focus refresh reporting only',async()=>{
 const f=fixture(),helper=f.handlers.fetchWorkspaceList('u'),rejected=assert.rejects(helper,/current helper error/);f.pending[0].reject(Error('current helper error'));await rejected;assert.deepEqual(f.errors,[]);
 const focus=f.handlers.refreshList(),newer=f.handlers.refreshList();f.pending[1].reject(Error('obsolete refresh'));await focus;assert.deepEqual(f.errors,[]);f.pending[2].reject(Error('current refresh'));await newer;assert.deepEqual(f.errors,['current refresh']);
});
