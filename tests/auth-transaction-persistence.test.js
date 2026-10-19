import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createWorkspacePersistence} from '../server/workspace-persistence.js';
import {createAuthSessionService} from '../server/auth-session-service.js';
import {installAuthRoutes} from '../server/auth-routes.js';
import {initialState,applyAction} from '../shared/model.js';
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const guestToken='a'.repeat(64),secondGuestToken='b'.repeat(64),otherToken='c'.repeat(64),credentials={name:'Saved researcher',email:'saved@example.test',password:'valid password'};
async function fixture(t){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'biolens-auth-stage-'));t.after(async()=>{const resolved=path.resolve(directory);assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));assert.ok(path.basename(resolved).startsWith('biolens-auth-stage-'));await fs.rm(resolved,{recursive:true,force:true});});
 const load={id:'load-a',revision:1,userId:'u',type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGT',source:'SIMULATED'}},edit={id:'edit-a',revision:2,userId:'u',type:'edit',payload:{start:0,end:1,sequence:'T'}};
 const database={users:{u:{id:'u',name:'Guest',guest:true,color:'#66dfb1'},v:{id:'v',name:'Other',guest:false,color:'#ad9cfa',email:'other@example.test',passwordHash:'vhash'}},sessions:Object.fromEntries([[guestToken,'u'],[secondGuestToken,'u'],[otherToken,'v']].map(([token,userId])=>[token,{userId,expires:Date.now()+10000000}])),workspaces:{a:{id:'a',owner:'u',members:['u'],roles:{},revision:2,events:[load,edit],state:applyAction(applyAction(initialState(),load),edit),snapshots:[],conflicts:[]}}};
 const initial=structuredClone(database);await fs.writeFile(path.join(directory,'workspaces.json'),JSON.stringify(database));await fs.writeFile(path.join(directory,'auth.json'),JSON.stringify({users:database.users,sessions:database.sessions}));
 const controls={phase:null,workspaceFailure:false,beforeAuthRename:null},writes=[],effects=[];
 const io={...fs,open:async(file,flags)=>{const auth=file===path.join(directory,'auth.json.tmp');if(auth&&controls.phase==='open')throw Error('fail open');const handle=await fs.open(file,flags);return {
  writeFile:async text=>{if(auth&&controls.phase==='write')throw Error('fail write');if(auth)writes.push(JSON.parse(text));return handle.writeFile(text);},
  sync:async()=>{if(auth&&controls.phase==='sync')throw Error('fail sync');return handle.sync();},
  close:async()=>{await handle.close();if(auth&&controls.phase==='close')throw Error('fail close');},
 };},rename:async(from,to)=>{if(to===path.join(directory,'auth.json')){if(controls.phase==='rename')throw Error('fail rename');await controls.beforeAuthRename?.();}else if(controls.workspaceFailure)throw Error('fail workspace');return fs.rename(from,to);}};
 const persistence=createWorkspacePersistence({directory,getDatabase:()=>database,io});await persistence.load();let userSerial=0,tokenSerial=0;
 const authSessions=createAuthSessionService({transactAuth:persistence.transactAuth,randomId:()=>`created-${++userSerial}`,randomToken:()=>String(++tokenSerial).padStart(64,'0')});
 const peers=new Map([[guestToken,{token:guestToken,socket:{close:()=>effects.push(['close',guestToken])}}],[secondGuestToken,{token:secondGuestToken,socket:{close:()=>effects.push(['close',secondGuestToken])}}],[otherToken,{token:otherToken,socket:{close:()=>effects.push(['close',otherToken])}}]]),routes=new Map();
 const session=req=>{const entry=database.sessions[req.token];return entry&&entry.expires>Date.now()&&database.users[entry.userId]?{...entry,token:req.token,user:database.users[entry.userId]}:null;};
 installAuthRoutes({get:(url,...handlers)=>routes.set(url,handlers.at(-1)),post:(url,...handlers)=>routes.set(url,handlers.at(-1))},{limited:()=>{},session,publicUser:user=>({id:user.id,name:user.name,color:user.color,guest:user.guest}),issueSession:async(res,token)=>{effects.push(['cookie',token]);res.cookieValue=token;},getDatabase:()=>database,bcrypt:{hash:async()=> 'newhash',compare:async(password,hash)=>password==='valid password'&&hash==='vhash'},peers,authSessions});
 const invoke=(name,body,token)=>{const res={statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;},clearCookie(){effects.push(['clear']);}};return {res,promise:routes.get('/api/auth/'+name)({body,token},res)};};
 return {directory,database,initial,controls,writes,effects,persistence,authSessions,invoke,session,reopen:()=>createWorkspacePersistence({directory}).load()};
}

test('auth stages receive detached frozen tables; mutation/throw/Promise/malformed results never publish or freeze live tables',async t=>{
 const f=await fixture(t),users=f.database.users,sessions=f.database.sessions;
 for(const stage of [auth=>{auth.users.u.name='Corrupt';return {...auth};},auth=>{throw Error('stage rejected');},async auth=>({...auth}),auth=>({users:auth.users,sessions:[]}),auth=>({users:{...auth.users,u:{...auth.users.u,invalid:NaN}},sessions:auth.sessions}),auth=>({users:auth.users,sessions:auth.sessions,value:()=>{}})])await assert.rejects(f.persistence.transactAuth(stage));
 assert.deepEqual(f.database,f.initial);assert.equal(f.database.users,users);assert.equal(f.database.sessions,sessions);assert.equal(Object.isFrozen(users.u),false);assert.equal(f.writes.length,0);
 const returned=await f.persistence.transactAuth(auth=>{assert.equal(Object.isFrozen(auth.users.u),true);return {...auth,value:auth.users.u};});returned.name='Caller mutation';assert.equal(f.database.users.u.name,'Guest');assert.equal(f.database.users,users);assert.equal(f.writes.length,0);assert.deepEqual((await f.reopen()).users,f.initial.users);
});

test('registration publishes only after commit, rotates guest tokens and preserves same-ID workspace/history plus concurrent workspace save',async t=>{
 const f=await fixture(t),ready=deferred(),release=deferred(),workspace=f.database.workspaces.a,oldUsers=f.database.users;f.controls.beforeAuthRename=()=>{ready.resolve();return release.promise;};
 const operation=f.invoke('register',credentials,guestToken);await ready.promise;assert.equal(f.database.users,oldUsers);assert.equal(f.session({token:guestToken}).user.guest,true);assert.deepEqual(f.effects,[]);
 workspace.state.name='Concurrent workspace change';const saved=f.persistence.save({workspaceIds:['a']});release.resolve();await operation.promise;await saved;
 assert.equal(operation.res.body.user.id,'u');assert.equal(operation.res.body.user.guest,false);assert.equal(f.database.workspaces.a,workspace);assert.equal(f.database.users.u.guest,false);assert.equal(oldUsers.u.guest,true);assert.equal(f.database.sessions[guestToken],undefined);assert.equal(f.database.sessions[secondGuestToken],undefined);assert.ok(f.database.sessions[otherToken]);
 assert.deepEqual(f.effects.map(item=>item[0]),['close','close','cookie']);const reopened=await f.reopen();assert.deepEqual(reopened.users,f.database.users);assert.deepEqual(reopened.sessions,f.database.sessions);assert.deepEqual(reopened.workspaces.a.events,f.initial.workspaces.a.events);assert.equal(reopened.workspaces.a.state.name,'Concurrent workspace change');assert.equal(reopened.workspaces.a.state.sequence,'TCGT');
});

test('each precommit IO failure leaves old live/restarted auth, no cookie/peer effects and no later staged auto-retry',async t=>{
 for(const phase of ['open','write','sync','close','rename']){const f=await fixture(t);f.controls.phase=phase;const operation=f.invoke('register',credentials,guestToken);await assert.rejects(operation.promise,new RegExp('fail '+phase));assert.deepEqual(f.database,f.initial);assert.deepEqual(f.effects,[]);assert.equal(f.session({token:guestToken}).user.guest,true);let reopened=await f.reopen();assert.deepEqual(reopened.users,f.initial.users);assert.deepEqual(reopened.sessions,f.initial.sessions);f.controls.phase=null;await f.persistence.save({workspaceIds:['a']});reopened=await f.reopen();assert.deepEqual(reopened.users,f.initial.users);assert.deepEqual(reopened.sessions,f.initial.sessions);}
});

test('generic auth saves queued before and during staged commit cannot overwrite new committed tables',async t=>{
 const f=await fixture(t),ready=deferred(),release=deferred();let renames=0;f.controls.beforeAuthRename=()=>{if(++renames===2){ready.resolve();return release.promise;}};
 const preceding=f.persistence.save({auth:true}),operation=f.invoke('register',credentials,guestToken);await ready.promise;const following=f.persistence.save({auth:true});release.resolve();await Promise.all([preceding,operation.promise,following]);
 assert.deepEqual(f.writes.map(value=>value.users.u.guest),[true,false,false]);assert.deepEqual((await f.reopen()).users,f.database.users);assert.deepEqual((await f.reopen()).sessions,f.database.sessions);
});

test('unrelated workspace persistence failure after auth barrier cannot misreport committed auth or undo its cookie',async t=>{
 const f=await fixture(t);f.controls.workspaceFailure=true;const auth=f.authSessions.register(guestToken,{...credentials,passwordHash:'newhash'}),workspace=f.persistence.save({workspaceIds:['a']}),failed=assert.rejects(workspace,/fail workspace/);const result=await auth;await failed;assert.equal(result.user.id,'u');assert.equal(f.database.users.u.guest,false);assert.deepEqual((await f.reopen()).users,f.database.users);f.controls.workspaceFailure=false;await f.persistence.save({});assert.deepEqual((await f.reopen()).sessions,f.database.sessions);
});

test('concurrent auth builders use latest committed tables without lost sessions or revoking registered devices',async t=>{
 const f=await fixture(t),registered=f.authSessions.register(guestToken,{...credentials,passwordHash:'newhash'}),guest=f.authSessions.guest(null),login=f.authSessions.login(f.initial.users.v),logout=f.authSessions.logout(otherToken);const [a,b,c]=await Promise.all([registered,guest,login,logout]);assert.equal(a.user.id,'u');assert.notEqual(b.user.id,'u');assert.equal(c.user.id,'v');assert.equal(Object.keys(f.database.users).length,3);for(const result of [a,b,c])assert.ok(f.database.sessions[result.token]);assert.equal(f.database.sessions[otherToken],undefined);assert.equal(f.database.sessions[guestToken],undefined);assert.equal(f.database.sessions[secondGuestToken],undefined);assert.deepEqual((await f.reopen()).sessions,f.database.sessions);
});

test('under-barrier uniqueness and credential hash revalidation reject stale stages and queue continues',async t=>{
 const f=await fixture(t),first=f.authSessions.register(guestToken,{...credentials,passwordHash:'newhash'}),collision=assert.rejects(f.authSessions.register(null,{...credentials,passwordHash:'different'}),error=>error.status===409);await first;await collision;
 const changed=f.persistence.transactAuth(auth=>({users:{...auth.users,v:{...auth.users.v,passwordHash:'changed'}},sessions:auth.sessions,value:null})),stale=assert.rejects(f.authSessions.login(f.initial.users.v),error=>error.status===401);await changed;await stale;const guest=await f.authSessions.guest(null);assert.equal(guest.user.guest,true);assert.equal(Object.values(f.database.users).filter(u=>u.email===credentials.email).length,1);assert.deepEqual((await f.reopen()).users,f.database.users);
});

test('failed login/logout have no token/cookie/peer effects; committed logout revokes only its token after restart',async t=>{
 for(const kind of ['login','logout']){const f=await fixture(t);f.controls.phase='rename';const operation=f.invoke(kind,kind==='login'?{email:'other@example.test',password:'valid password'}:{},kind==='logout'?guestToken:undefined);await assert.rejects(operation.promise,/fail rename/);assert.deepEqual(f.database,f.initial);assert.deepEqual(f.effects,[]);assert.deepEqual((await f.reopen()).sessions,f.initial.sessions);f.controls.phase=null;const logout=f.invoke('logout',{},guestToken);await logout.promise;assert.deepEqual(f.effects,[['close',guestToken],['clear']]);const reopened=await f.reopen();assert.equal(reopened.sessions[guestToken],undefined);assert.ok(reopened.sessions[secondGuestToken]);assert.ok(reopened.sessions[otherToken]);}
});
