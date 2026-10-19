import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installAuthRoutes} from '../server/auth-routes.js';
import {createAuthSessionService} from '../server/auth-session-service.js';

function fixture(){
 const routes=[],calls=[],limited=()=>{},peers=new Map();let database={users:{},sessions:{}},saveError=null;
 const deps={limited,peers,getDatabase:()=>database,session:req=>req.session||null,
  publicUser:u=>({id:u.id,name:u.name,color:u.color,guest:u.guest}),
  issueSession:async(_res,token)=>calls.push(['issue',token]),
  bcrypt:{hash:async(...args)=>{calls.push(['hash',...args]);return 'secret-hash';},compare:async(...args)=>{calls.push(['compare',...args]);return true;}}};
 deps.authSessions=createAuthSessionService({randomId:()=> 'created',randomToken:()=> 'new-token',transactAuth:async stage=>{const input=structuredClone({users:database.users,sessions:database.sessions}),result=stage(input,{now:Date.now()});if(result.users!==input.users||result.sessions!==input.sessions){if(saveError)throw saveError;database.users=structuredClone(result.users);database.sessions=structuredClone(result.sessions);calls.push(['commit']);}return structuredClone(result.value);}});
 installAuthRoutes({get:(...args)=>routes.push(['get',...args]),post:(...args)=>routes.push(['post',...args])},deps);
 function response(){return {code:200,status(code){this.code=code;return this;},json(value){this.value=value;calls.push(['json',value]);return this;},clearCookie(...args){calls.push(['clearCookie',...args]);}};}
 return {routes,calls,deps,peers,get db(){return database;},setDb:value=>{database=value;},failSave:error=>{saveError=error;},invoke:(index,req,res=response())=>({res,promise:Promise.resolve(routes[index].at(-1)(req,res)).catch(error=>{if(error.status){res.status(error.status).json({error:error.message});return;}throw error;})})};
}
const credentials={name:'Researcher',email:'USER@example.test',password:'Valid password 123'};
test('auth registration preserves five endpoint/middleware identities and ordering',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>r.slice(0,2)),[['get','/api/auth/me'],['post','/api/auth/guest'],['post','/api/auth/register'],['post','/api/auth/login'],['post','/api/auth/logout']]);
 for(const index of [1,2,3])assert.equal(f.routes[index][2],f.deps.limited);assert.deepEqual(f.routes.map(r=>r.length),[3,4,4,4,3]);
});
test('me and existing guest reuse canonical session without issuing a new cookie',async()=>{
 const f=fixture(),u={id:'u',name:'Existing',guest:true,passwordHash:'never-public'};
 assert.deepEqual(f.invoke(0,{}).res.value,{user:null});assert.deepEqual(f.invoke(0,{session:{user:u}}).res.value.user,{id:'u',name:'Existing',color:undefined,guest:true});
 await f.invoke(1,{session:{user:u}}).promise;assert.equal(f.calls.some(c=>c[0]==='issue'||c[0]==='create'),false);
});
test('new guest uses current live database count and issues before responding',async()=>{
 const f=fixture();f.setDb({users:{one:{},two:{}},sessions:{}});await f.invoke(1,{}).promise;
 assert.deepEqual(f.calls.map(c=>c[0]),['commit','issue','json']);assert.equal(f.db.users.created.name,'Researcher 3');assert.equal(f.db.users.created.guest,true);assert.deepEqual(f.calls[1],['issue','new-token']);
});
test('registration preserves validation/collision barriers and same-guest identity',async()=>{
 for(const changed of [{email:'bad'},{email:'a'.repeat(255)+'@x.test'},{password:'short'},{password:'x'.repeat(101)},{name:' '},{name:'x'.repeat(61)}]){const f=fixture(),r=f.invoke(2,{body:{...credentials,...changed}});await r.promise;assert.equal(r.res.code,400);assert.equal(f.calls.some(c=>['create','hash','issue'].includes(c[0])),false);}
 const duplicate=fixture();duplicate.db.users.old={email:'user@example.test'};const rejected=duplicate.invoke(2,{body:credentials});await rejected.promise;assert.equal(rejected.res.code,409);assert.equal(duplicate.calls.some(c=>c[0]==='hash'),false);
 const f=fixture(),u={id:'same-guest',name:'Guest',guest:true};f.db.users[u.id]=u;f.db.sessions.guest={userId:u.id,expires:Date.now()+100000};const r=f.invoke(2,{body:credentials,session:{user:u,token:'guest'}});await r.promise;
 assert.equal(r.res.value.user.id,u.id);assert.equal(f.db.users[u.id].guest,false);assert.equal(f.db.users[u.id].email,'user@example.test');assert.equal(f.db.users[u.id].passwordHash,'secret-hash');assert.equal(Object.keys(f.db.users).length,1);assert.equal(u.guest,true,'Previously published user object was not mutated');assert.deepEqual(f.calls[0],['hash',credentials.password,12]);assert.deepEqual(f.calls.map(c=>c[0]),['hash','commit','issue','json']);assert.equal(Object.hasOwn(r.res.value.user,'passwordHash'),false);assert.equal(f.db.sessions.guest,undefined);
});
test('hash rejection leaves existing guest unchanged and creates no account or session',async()=>{
 for(const existing of [false,true]){const f=fixture(),error=Error('Hash failed'),u={id:'guest',name:'Guest',guest:true};if(existing)f.db.users[u.id]=u;
  f.deps.bcrypt.hash=async()=>{throw error;};const before=structuredClone(f.db);
  await assert.rejects(f.invoke(2,{body:credentials,...(existing?{session:{user:u}}:{})}).promise,e=>e===error);
  assert.deepEqual(f.db,before);assert.equal(f.calls.some(c=>['create','issue','json'].includes(c[0])),false);
 }
});

test('registration rechecks email collision after asynchronous hashing before mutation',async()=>{
 const f=fixture(),u={id:'guest',name:'Guest',guest:true};f.db.users[u.id]=u;let finish;
 f.deps.bcrypt.hash=()=>new Promise(resolve=>{finish=resolve;});
 const pending=f.invoke(2,{body:credentials,session:{user:u}});
 f.db.users.winner={id:'winner',email:'user@example.test',guest:false};finish('hash');await pending.promise;
 assert.equal(pending.res.code,409);assert.deepEqual(u,{id:'guest',name:'Guest',guest:true});assert.equal(f.calls.some(c=>['create','issue'].includes(c[0])),false);
});

test('login reads live account binding and retains password rejection without cookie issuance',async()=>{
 const f=fixture(),u={id:'registered',name:'R',guest:false,email:'user@example.test',passwordHash:'hash'};f.setDb({users:{[u.id]:u},sessions:{}});const r=f.invoke(3,{body:credentials});await r.promise;assert.equal(r.res.code,200);assert.equal(r.res.value.user.id,'registered');assert.deepEqual(f.calls[0],['compare',credentials.password,'hash']);
 for(const password of [undefined,123,'x'.repeat(101)]){const denied=fixture(),result=denied.invoke(3,{body:{email:'user@example.test',password}});await result.promise;assert.equal(result.res.code,401);assert.equal(denied.calls.some(c=>c[0]==='issue'),false);}
 const failed=fixture();failed.db.users[u.id]=u;failed.deps.bcrypt.compare=async()=>false;const invalid=failed.invoke(3,{body:credentials});await invalid.promise;assert.equal(invalid.res.code,401);assert.equal(failed.calls.some(c=>c[0]==='issue'),false);
});
test('logout revokes only current token/peers, persists auth before clearing cookie, and propagates persistence failure',async()=>{
 const f=fixture();f.db.users.u={id:'u',name:'U',guest:false};f.db.sessions={a:{userId:'u',expires:Date.now()+100000},b:{userId:'u',expires:Date.now()+100000}};f.peers.set('a',{token:'a',socket:{close:(...args)=>f.calls.push(['close',...args])}});f.peers.set('b',{token:'b',socket:{close:()=>assert.fail('Unrelated peer closed')}});
 await f.invoke(4,{session:{token:'a'}}).promise;assert.deepEqual(Object.keys(f.db.sessions),['b']);assert.deepEqual(f.calls.map(c=>c[0]),['commit','close','clearCookie','json']);assert.deepEqual(f.calls[1],['close',4001,'Signed out']);assert.deepEqual(f.calls[2],['clearCookie','biolens',{path:'/'}]);
 const failed=fixture(),error=Error('Persistence failed');failed.db.users.u={id:'u',guest:false};failed.db.sessions.a={userId:'u',expires:Date.now()+100000};failed.peers.set('a',{token:'a',socket:{close:()=>assert.fail('Failed logout must not close peer')}});failed.failSave(error);await assert.rejects(failed.invoke(4,{session:{token:'a'}}).promise,e=>e===error);assert.equal(failed.calls.some(c=>['json','clearCookie'].includes(c[0])),false);assert.ok(failed.db.sessions.a);
 const signedOut=fixture();await signedOut.invoke(4,{}).promise;assert.deepEqual(signedOut.calls.map(c=>c[0]),['clearCookie','json']);
});
test('bootstrap installs auth once after health and before authorized workspaces with live database getter',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),call='installAuthRoutes(app,{limited,session,publicUser,issueSession,getDatabase:()=>db,bcrypt,peers,authSessions});',at=source.indexOf(call);
 assert.ok(at>source.indexOf('app.get("/api/health"'));assert.ok(at<source.indexOf('installWorkspaceCollectionRoutes(app,'));assert.equal(source.indexOf(call,at+1),-1);assert.doesNotMatch(source,/app\.(?:get|post)\("\/api\/auth\//);
});
