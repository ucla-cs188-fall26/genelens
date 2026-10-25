import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renameSessionFixture} from './helpers/rename-session-app-fixture.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
test('actual rename completion closes only its current session after accepted action',()=>renameSessionFixture(async f=>{
 const {pending}=await f.start();assert.deepEqual(f.calls,[['rename',{name:'New name'}]]);await f.finish();await pending;
 assert.deepEqual(f.calls,[['rename',{name:'New name'}],['modal',null],['refresh']]);
}));
for(const scenario of ['different dialog','reopened rename','workspace owner','account owner'])test(`actual delayed rename acknowledgement cannot close ${scenario}`,()=>renameSessionFixture(async f=>{
 const {pending}=await f.start();
 if(scenario==='different dialog')await f.setModal('annotations');
 else if(scenario==='reopened rename'){await f.setModal(null);await f.setModal('rename');}
 else await f.observeOwner(scenario==='account owner'?'other':'u',scenario==='workspace owner'?'other':'w');
 const count=f.calls.length;await f.finish();await pending;assert.deepEqual(f.calls.slice(count),[['refresh']]);
}));
test('App ownership changes invalidate modal sessions before state setters',async()=>{
 const transport=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8'),accept=transport.slice(transport.indexOf('  function accept('),transport.indexOf('  function action('));
 const invalidation=accept.indexOf('invalidateModalOwner(statusIdentity.current?.userId,w.id);');
 assert.ok(invalidation>=0,'Workspace adoption uses the canonical verified actor');
 assert.ok(invalidation<accept.indexOf('workRef.current = w;'),'Invalidate old modal ownership before publishing the adopted workspace');
 assert.ok(invalidation<accept.indexOf('setWork(w)'),'Invalidate before the workspace state setter');
 const authSource=await readFile(new URL('../src/workspace-auth-transitions.js',import.meta.url),'utf8'),finish=authSource.slice(authSource.indexOf('  async function finishAuthSession('),authSource.indexOf('  async function runAccountMutation('));
 assert.match(finish,/invalidateModalOwner\(me\?\.id,authIdentity.current.modalWorkspaceId\);\s*setUser/,'Both login and registration publish through the unified verified-session owner gate');
 assert.match(finish,/const result=await handle.promise/);
 assert.match(finish,/authController.current.isCurrent\(handle\)/);
 assert.doesNotMatch(source,/\[modal, setModal\] = useState/);
});
