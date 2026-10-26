import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkspaceRequestAccess} from '../server/workspace-request-access.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';

const token='a'.repeat(64);
const request=(cookie=`biolens=${token}`)=>({headers:{cookie}});
function fixture(){
 let database={users:{u:{id:'u',name:'Researcher',guest:true}},sessions:{[token]:{userId:'u',expires:Date.now()+60000}},workspaces:{}};
 let reads=0;const service=createWorkspaceRequestAccess({getDatabase:()=>{reads++;return database}});
 return {service,get db(){return database},set db(value){database=value},get reads(){return reads}};
}

test('session reads current canonical auth on every call and never returns a stale replaced user',()=>{
 const f=fixture();assert.equal(f.reads,0);const first=f.service.session(request(`other=x; biolens=${token}; more=y`));
 assert.equal(first.user,f.db.users.u);assert.equal(first.token,token);assert.notEqual(first,f.db.sessions[token]);
 const replacement={id:'u',name:'Registered',guest:false};f.db={...f.db,users:{u:replacement}};
 assert.equal(f.service.session(request()).user,replacement);assert.equal(f.reads,2);
 f.db={...f.db,sessions:{}};assert.equal(f.service.session(request()),null);
 f.db={...f.db,sessions:{[token]:{userId:'missing',expires:Date.now()+60000}}};assert.equal(f.service.session(request()),null);
});

test('cookie boundary and expiration rules remain exact, including equality at expiration',()=>{
 const f=fixture(),previous=Date.now;Date.now=()=>100;
 try{
  f.db.sessions[token].expires=100;assert.equal(f.service.session(request()),null);
  f.db.sessions[token].expires=101;assert.equal(f.service.session(request()).user.id,'u');
  for(const cookie of ['',`notbiolens=${token}`,`biolens=${'A'.repeat(64)}`,`biolens=${'a'.repeat(63)}`])assert.equal(f.service.session(request(cookie)),null);
 }finally{Date.now=previous}
});

test('authorize shares session lookup and stops middleware with the existing 401 payload',()=>{
 const f=fixture();let next=0;const req=request();f.service.authorize(req,{status:()=>assert.fail('Unexpected unauthorized')},()=>next++);
 assert.equal(next,1);assert.equal(req.auth.user,f.db.users.u);
 f.db.sessions={};const response=serializedWorkspaceResponse({code:null,body:null,status(code){this.code=code;return this},json(body){this.body=body;return this}});
 assert.equal(f.service.authorize(request(),response,()=>next++),response);assert.equal(next,1);assert.equal(response.code,401);assert.deepEqual(response.body,{error:'Sign in to open this workspace.'});
});

test('workspace authority preserves current membership, owner/viewer distinctions and exact copy exception',()=>{
 const f=fixture(),work={id:'A',owner:'owner',members:['owner','u','editor'],roles:{u:'viewer',editor:'editor'}};f.db.workspaces.A=work;
 const req={params:{id:'A'},auth:{userId:'u'},method:'GET',path:'/api/workspaces/A'};
 assert.equal(f.service.workspace(req),work);
 for(const method of ['POST','PUT','DELETE'])assert.throws(()=>f.service.workspace({...req,method}),error=>error.status===403&&error.message==='This project is read-only. Create your own copy to edit.');
 assert.equal(f.service.workspace({...req,method:'POST',path:'/api/workspaces/A/copy'}),work);
 assert.throws(()=>f.service.workspace({...req,method:'POST',path:'/api/workspaces/A/copy-extra'}),error=>error.status===403);
 for(const userId of ['owner','editor'])assert.equal(f.service.workspace({...req,method:'POST',auth:{userId}}),work);
 assert.throws(()=>f.service.workspace({...req,auth:{userId:'stranger'}}),error=>error.status===404&&error.message==='Workspace not found.');
 f.db={...f.db,workspaces:{A:{...work,members:['owner']}}};assert.throws(()=>f.service.workspace(req),error=>error.status===404);
 f.db.workspaces={};assert.throws(()=>f.service.workspace(req),error=>error.status===404);
});

test('one request authority instance initializes before import middleware and is shared by HTTP/durable/socket consumers',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8');
 const initialized=source.indexOf('const {session,authorize,workspace}=createWorkspaceRequestAccess({getDatabase:()=>db});');
 assert.ok(initialized>source.indexOf('await init();'));
 assert.ok(initialized<source.indexOf('app.use(projectImportBody(authorize))'));
 assert.equal(source.match(/createWorkspaceRequestAccess\(\{/g)?.length,1);
 assert.match(source,/installAuthRoutes\(app,\{limited,session,/);
 assert.match(source,/createWorkspaceDurableReads\(\{session,/);
 assert.match(source,/installWorkspaceSocket\(server,\{isStopping:shutdown.isStopping,wss,session,/);
});
