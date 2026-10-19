import test from 'node:test';
import assert from 'node:assert/strict';
import {createAuthSessionController} from '../shared/auth-session-controller.js';
const guest={id:'guest',name:'Guest',guest:true},account={id:'account',name:'Account',guest:false};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('auth mutation claim is synchronous across all dialog intents and remains locked through authoritative session read',async()=>{
 const calls=[];let release,read;const controller=createAuthSessionController(async(path,body)=>{calls.push([path,body]);if(path==='/auth/login')return new Promise(resolve=>{release=resolve;});return new Promise(resolve=>{read=resolve;});});
 const first=controller.mutate('login',{email:'first',password:'captured'});assert.equal(controller.mutate('logout',{}).accepted,false);assert.equal(controller.mutate('register',{}).accepted,false);assert.equal(calls.length,0);
 await tick();release({user:account});await tick();assert.equal(controller.mutate('guest',{}).accepted,false);read({user:account});const result=await first.promise;assert.equal(result.user.id,'account');assert.equal(calls.filter(x=>x[1]!==undefined).length,1);
});
test('StrictMode bootstrap joins one promise/guest mutation and old bootstrap handle cannot publish after later auth',async()=>{
 const calls=[];let session=null;const controller=createAuthSessionController(async(path,body)=>{calls.push(path);if(path==='/auth/guest'){session=guest;return {user:guest};}if(path==='/auth/login'){session=account;return {user:account};}return {user:session};});
 const first=controller.bootstrap(),second=controller.bootstrap();assert.equal(second.joined,true);assert.equal(first.promise,second.promise);const result=await second.promise;assert.equal(result.user.id,'guest');assert.deepEqual(calls,['/auth/me','/auth/guest','/auth/me']);
 const newer=controller.mutate('login',{});await newer.promise;assert.equal(controller.isCurrent(first),false);assert.equal(controller.isCurrent(second),false);assert.equal(controller.isCurrent(newer),true);
});
test('issued mutation ambiguity reconciles actual cookie identity rather than rolling back response identity',async()=>{
 let session=guest,posts=0;const controller=createAuthSessionController(async(path,body)=>{if(body!==undefined){posts++;session=account;throw Error('Body unavailable after cookie changed');}return {user:session};});
 const result=await controller.mutate('login',{}).promise;assert.equal(result.status,'verified');assert.equal(result.user.id,'account');assert.match(result.mutationError.message,/cookie changed/);assert.equal(posts,1);
});
test('unknown session blocks cookie mutation; GET-only recovery of null does not replay POST, explicit guest can follow',async()=>{
 let readable=false,session=null;const calls=[];const controller=createAuthSessionController(async(path,body)=>{calls.push(path);if(path==='/auth/login')return {user:account};if(path==='/auth/guest'){session=guest;return {user:guest};}if(!readable)throw Error('Session offline');return {user:session};});
 const first=await controller.mutate('login',{}).promise;assert.equal(first.status,'unknown');assert.equal(controller.mutate('logout',{}).accepted,false);assert.equal(controller.mutate('register',{}).accepted,false);
 assert.equal((await controller.reconcile().promise).status,'unknown');readable=true;const recovered=await controller.reconcile().promise;assert.equal(recovered.status,'verified');assert.equal(recovered.user,null);assert.equal(calls.filter(p=>p==='/auth/login').length,1);assert.equal(calls.includes('/auth/guest'),false);
 const explicit=await controller.mutate('guest',{}).promise;assert.equal(explicit.user.id,'guest');assert.equal(calls.filter(p=>p==='/auth/guest').length,1);
});
test('logout then guest verification is one critical section with exact cookie mutation count',async()=>{
 let session=account;const calls=[];const controller=createAuthSessionController(async(path)=>{calls.push(path);if(path==='/auth/logout'){session=null;return {ok:true};}if(path==='/auth/guest'){session=guest;return {user:guest};}return {user:session};});
 const handle=controller.mutate('logout',{});assert.equal(controller.mutate('login',{}).accepted,false);const result=await handle.promise;assert.equal(result.user.id,'guest');assert.deepEqual(calls,['/auth/logout','/auth/me','/auth/guest','/auth/me']);assert.equal(result.createdGuest,true);
});
test('malformed me responses remain unknown; null is a known signed-out session',async()=>{
 for(const body of [undefined,{}, {user:undefined},{user:{}},{user:{id:'u',name:'Name'}}]){const controller=createAuthSessionController(async()=>body);assert.equal((await controller.reconcile().promise).status,'unknown');assert.equal(controller.mutate('guest',{}).accepted,false);}
 const known=createAuthSessionController(async()=>({user:null}));assert.equal((await known.reconcile().promise).status,'verified');assert.equal(known.snapshot().mutationBlocked,false);
});
test('verified account mismatch never publishes response user as actual browser identity',async()=>{
 const controller=createAuthSessionController(async(path)=>path==='/auth/login'?{user:guest}:{user:account});const result=await controller.mutate('login',{}).promise;assert.equal(result.user.id,'account');assert.match(result.mutationError.message,/differs/);
});
test('rejected login with a known current session remains verified and preserves original server error',async()=>{
 const controller=createAuthSessionController(async(path)=>{if(path==='/auth/login')throw Object.assign(Error('Incorrect password'),{status:401});return {user:guest};});const result=await controller.mutate('login',{}).promise;assert.equal(result.status,'verified');assert.equal(result.user.id,'guest');assert.equal(result.mutationError.status,401);assert.equal(controller.snapshot().mutationBlocked,false);
});
test('concurrent recovery is singleflight and unsupported mutations never dispatch',async()=>{
 let release,calls=0;const controller=createAuthSessionController(()=>{calls++;return new Promise(resolve=>{release=resolve;});});const first=controller.reconcile();assert.equal(controller.reconcile().accepted,false);assert.throws(()=>controller.mutate('invented',{}),/Unsupported/);await tick();release({user:null});await first.promise;assert.equal(calls,1);
});
