import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
const source=await readFile(new URL('../e2e/v4-layout.spec.js',import.meta.url),'utf8'),start=source.indexOf('async function fixture('),end=source.indexOf('const switcher=',start);
assert.ok(start>=0&&end>start);
// Execute the actual fixture and capture its route handler; no browser/server.
const fixture=Function('initialState','applyAction','expect',source.slice(start,end)+';return fixture;')(initialState,applyAction,()=>({toHaveAttribute:async()=>{}}));
async function capture(newUser){let handler;const calls=[],page={on(){},async addInitScript(){},async route(pattern,callback){assert.equal(pattern,'**/api/**');handler=callback;},async goto(){},locator(){return {};}};await fixture(page,{newUser});return {calls,async request(path,method='GET'){calls.push({path,method});let json;await handler({request:()=>({url:()=>`http://fixture${path}`,method:()=>method}),fulfill:async response=>{json=structuredClone(response.json);}});return json;}};}

test('actual new-user layout route persists verified guest identity across subsequent me calls',async()=>{
 const f=await capture(true);assert.deepEqual(await f.request('/api/auth/me'),{user:null});const guest=await f.request('/api/auth/guest','POST');assert.equal(guest.user.guest,true);assert.equal(guest.user.id,'layout-user');assert.equal(guest.user.name,'Layout tester');assert.equal(guest.user.color,'#66dfb1');assert.deepEqual(await f.request('/api/auth/me'),guest);assert.deepEqual(await f.request('/api/auth/me'),guest);assert.equal(f.calls.filter(c=>c.method==='POST').length,1);
});

test('actual known-account layout route remains nonguest without manufacturing guest requests',async()=>{
 const f=await capture(false);const first=await f.request('/api/auth/me');assert.equal(first.user.guest,false);assert.equal(first.user.id,'layout-user');assert.deepEqual(await f.request('/api/auth/me'),first);assert.deepEqual(f.calls.map(c=>c.method),['GET','GET']);
});
