import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createAuthSessionController} from '../shared/auth-session-controller.js';

// Real HTTP/Set-Cookie integration with a small explicit cookie jar. Native browser
// processing is separately covered by v4-auth-session-ownership.spec.js.
test('real cookie mutations reconcile authoritative identity and retain registered guest workspace after an ambiguous login response',{timeout:30000},async()=>{
 const directory=await mkdtemp(path.join(os.tmpdir(),'biolens-auth-cookie-'));
 const child=spawn(process.execPath,['server/index.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,HOST:'127.0.0.1',PORT:'0',BIOLENS_DATA:directory},stdio:['ignore','pipe','pipe']});
 let output='',base,cookie='',failLoginBody=false;const calls=[];
 const exited=new Promise(resolve=>child.once('exit',resolve));
 try{
  base=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Auth test server readiness timeout: '+output)),10000);
   const onData=chunk=>{output+=chunk;const match=output.match(/BioLens server listening on (http:\/\/127\.0\.0\.1:\d+)/);if(match){clearTimeout(timer);resolve(match[1]);}};
   child.stdout.on('data',onData);child.stderr.on('data',chunk=>{output+=chunk;});child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',code=>{clearTimeout(timer);reject(Error(`Auth test server exited ${code}: ${output}`));});
  });
  async function request(endpoint,body){
   calls.push({endpoint,body});const response=await fetch(base+'/api'+endpoint,{method:body===undefined?'GET':'POST',headers:{...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
   const received=response.headers.get('set-cookie');if(received)cookie=received.split(';')[0];
   const value=await response.json();
   // The browser has already consumed the actual Set-Cookie. Losing the body
   // must not make the controller publish its previous account or repeat POST.
   if(endpoint==='/auth/login'&&failLoginBody){failLoginBody=false;throw Error('Simulated client body failure after real Set-Cookie');}
   if(!response.ok)throw Object.assign(Error(value.error||'HTTP request failed'),{status:response.status});return value;
  }
  const controller=createAuthSessionController(request),boot=controller.bootstrap();const first=await boot.promise;assert.equal(first.status,'verified');assert.equal(first.user.guest,true);const originalId=first.user.id,guestCookie=cookie;
  let work=await request('/workspaces',{name:'Real cookie continuity'});
  work=(await request(`/workspaces/${work.id}/events`,{id:'auth-cookie-load',revision:work.revision,type:'load',payload:{genome:'custom',chrom:'sequence',start:0,sequence:'ACGTACGT',source:'SIMULATED'}})).workspace;
  const credentials={name:'Cookie researcher',email:'cookie@example.test',password:'Cookie password 123'},registration=controller.mutate('register',credentials);
  assert.equal(controller.mutate('logout',{}).accepted,false);const registered=await registration.promise;assert.equal(registered.user.id,originalId);assert.equal(registered.user.guest,false);assert.notEqual(cookie,guestCookie);assert.equal((await request(`/workspaces/${work.id}`)).state.sequence,'ACGTACGT');
  const obsoleteGuest=await fetch(base+'/api/auth/me',{headers:{Cookie:guestCookie}});assert.equal((await obsoleteGuest.json()).user,null,'Pre-upgrade guest bearer must not authenticate the saved account');
  const obsoleteWorkspace=await fetch(base+`/api/workspaces/${work.id}`,{headers:{Cookie:guestCookie}});assert.equal(obsoleteWorkspace.status,401);
  const beforeLogout=calls.length,loggedOut=await controller.mutate('logout',{}).promise;assert.equal(loggedOut.user.guest,true);assert.notEqual(loggedOut.user.id,originalId);
  assert.deepEqual(calls.slice(beforeLogout).map(call=>call.endpoint),['/auth/logout','/auth/me','/auth/guest','/auth/me']);
  await assert.rejects(request(`/workspaces/${work.id}`),error=>error.status===404);
  const beforeLogin=calls.length;failLoginBody=true;const login=await controller.mutate('login',credentials).promise;
  assert.equal(login.status,'verified');assert.equal(login.user.id,originalId);assert.match(login.mutationError.message,/after real Set-Cookie/);assert.deepEqual(calls.slice(beforeLogin).map(call=>call.endpoint),['/auth/login','/auth/me']);
  assert.equal((await request(`/workspaces/${work.id}`)).state.sequence,'ACGTACGT');assert.equal((await request('/auth/me')).user.id,originalId);
 }finally{
  if(child.exitCode===null&&child.signalCode===null)child.kill();
  let timer;await Promise.race([exited,new Promise(resolve=>{timer=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');resolve();},3000);})]);clearTimeout(timer);
  if(child.exitCode===null&&child.signalCode===null)await exited;
  // Only the exact newly created, validated temporary directory is removed.
  const resolved=path.resolve(directory),temporary=path.resolve(os.tmpdir());assert.equal(path.dirname(resolved),temporary);assert.ok(path.basename(resolved).startsWith('biolens-auth-cookie-'));await rm(resolved,{recursive:true,force:true});
 }
});
