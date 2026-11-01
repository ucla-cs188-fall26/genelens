import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

// Deliberately restricted source contract, not a general JavaScript parser.
// A new route/response/user shape must be reviewed and added explicitly rather
// than silently falling outside a loose regex that only finds valid fixtures.
const flatUser=/\buser\s*=\s*(\{(?:(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|[^{}'"`])*\})/g;
// Reviewed native fault injection has no successful user response: its only
// substitute is this 503 error; the successful branch reaches the real server.
const verificationErrorOnlyRoute="await page.route('**/api/auth/me',async route=>{if(faultNextMe){faultNextMe=false;meFaults++;await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'SIMULATED verification unavailable'})});}else await route.continue();});";
export function checkAuthFixture(source,label){
 // Checkout line endings do not change the reviewed route/publication contract.
 source=source.replace(/\r\n/g,'\n');
 source=source.replace(verificationErrorOnlyRoute,'');
 let mocks=0,phasedGuest=false;
 const endpoints=[...source.matchAll(/(['"])\/api\/auth\/me\1/g)];
 assert.equal(endpoints.length,[...source.matchAll(/\/api\/auth\/me/g)].length,`${label}: unreviewed nonliteral/glob auth/me shape`);
 for(const match of endpoints){
  const before=source.slice(Math.max(0,match.index-120),match.index),after=source.slice(match.index+match[0].length);
  if(/\.request\.get\(\s*$/.test(before))continue; // Real server identity, not a fixture.
  if(/\bpage\.waitForResponse\(response=>new URL\(response\.url\(\)\)\.pathname===\s*$/.test(before)&&after.startsWith('&&response.status()===200);'))continue; // Read-only real response observation.
  assert.match(before,/(?:path|p)\s*===\s*$/,`${label}: unreviewed auth/me call shape`);
  const phaseResponse="){const current=phase==='guest'?guest:phase==='signed-out'?null:user;bounded(authReads,{phase,userId:current?.id??null,name:current?.name??null,guest:current?.guest??null});data={user:current};}";
  if(after.startsWith(')value={user:authenticated?user:null};')){
   // Reviewed first-visit bootstrap: /me is anonymous until exactly the
   // existing POST guest handshake publishes the explicit guest identity.
   assert.match(source,/let authenticated=false,overflow=false;/,`${label}: anonymous bootstrap required`);
   assert.equal([...source.matchAll(/\bauthenticated\s*=(?!=)/g)].length,2,`${label}: unreviewed guest identity assignments`);
   assert.ok(source.includes("if(path==='/api/auth/guest'&&request.method()==='POST'){\n   keep(guestPosts,{path,body:request.postDataJSON()});authenticated=true;return route.fulfill({json:{user}});\n  }"),`${label}: exact guest handshake publication required`);
   assert.match(source,/\bguest:true\s*}/,`${label}: created identity must be an explicit guest`);
  }else if(after.startsWith(phaseResponse)){
   phasedGuest=true;
   assert.match(source,/\bphase='signed-in'/,`${label}: initial signed-in phase required`);
   assert.equal([...source.matchAll(/\bphase\s*=(?!=)/g)].length,3,`${label}: unreviewed phase identity assignments`);
   assert.ok(source.includes("if(kind==='logout'){loggedOut=true;phase='signed-out';return route.fulfill({json:{user:null}});}"),`${label}: exact anonymous logout publication required`);
   assert.ok(source.includes("if(kind==='guest'){guestCreated=true;phase='guest';return route.fulfill({json:{user:guest}});}"),`${label}: exact guest publication required`);
   assert.ok(source.includes("const kind=referencePipelinePostKind(path,body,{phase,workspaceId:work.id});"),`${label}: phase transitions require reviewed exact POST policy`);
   assert.ok(source.includes("import {referencePipelinePostKind} from './helpers/reference-pipeline-post-policy.js';"),`${label}: phase policy must be actual reviewed helper`);
  }else assert.match(after,/^\s*\)\s*(?:(?:data|json|value)\s*=\s*\{\s*user(?:\s*:\s*sessionUser)?\s*\}|data\s*=\s*\{user:loggedOut\?null:user\})/,`${label}: unreviewed auth/me response shape`);
  if(/^\s*\)\s*data\s*=\s*\{user:loggedOut\?null:user\}/.test(after)){
   assert.match(source,/\bloggedOut=false\b/,`${label}: logout fixture must begin with the declared user`);
   assert.equal([...source.matchAll(/\bloggedOut\s*=/g)].length,2,`${label}: unreviewed logout identity transitions`);
   assert.match(source,/if\(path==='\/api\/auth\/logout'\)\{loggedOut=true;return route\.fulfill\(\{json:\{user:null\}\}\);\}/,`${label}: logout must publish anonymous identity explicitly`);
  }
  if(/^\s*\)\s*data\s*=\s*\{user:sessionUser\}/.test(after)){
   assert.match(source,/let sessionUser=newUser\?null:user;/,`${label}: unreviewed initial session identity`);
   assert.match(source,/else if\(path==='\/api\/auth\/guest'&&route\.request\(\)\.method\(\)==='POST'\)\{user\.guest=true;sessionUser=user;data=\{user\};\}/,`${label}: unreviewed guest session transition`);
  }
  mocks++;
 }
 if(!mocks)return 0;
 const declarations=[...source.matchAll(/\buser\s*=/g)],users=[...source.matchAll(flatUser)];
 assert.equal(declarations.length,1,`${label}: expected one reviewed user declaration`);
 assert.equal(users.length,1,`${label}: user must remain a reviewed flat literal`);
 const literal=users[0][1];
 assert.match(literal,/\bid\s*:/,`${label}: user id missing`);assert.match(literal,/\bname\s*:/,`${label}: user name missing`);
 const guest=[...literal.matchAll(/\bguest\s*:\s*(true|false)\s*(?=[,}])/g)];
 assert.equal(guest.length,1,`${label}: auth/me fixture requires explicit boolean guest`);
 if(phasedGuest){
  assert.equal(guest[0][1],'false',`${label}: original phase user must be signed in`);
  const declarations=[...source.matchAll(/\bguest\s*=/g)],literals=[...source.matchAll(new RegExp(flatUser.source.replace('\\buser','\\bguest'),'g'))];
  assert.equal(declarations.length,1,`${label}: one guest identity declaration required`);assert.equal(literals.length,1,`${label}: guest must be a flat literal`);
  const value=literals[0][1];assert.match(value,/\bguest\s*:\s*true\s*(?=[,}])/,`${label}: explicit true guest required`);
  for(const key of ['id','name']){const field=new RegExp('\\b'+key+"\\s*:\\s*'[^'\\n]+'(?:\\+layout)?\\s*(?=[,}])");assert.match(value,field,`${label}: literal guest ${key} required`);assert.notEqual(value.match(field)?.[0],literal.match(field)?.[0],`${label}: guest ${key} must differ from original`);}
 }
 return mocks;
}
async function sources(directory){const result=[];for(const entry of await readdir(directory,{withFileTypes:true})){const path=new URL(entry.name+(entry.isDirectory()?'/':''),directory);if(entry.isDirectory())result.push(...await sources(path));else if(entry.isFile()&&entry.name.endsWith('.js'))result.push(path);}return result;}

test('every mocked e2e auth/me branch and helper uses reviewed publicUser guest contract',async()=>{
 let mocks=0;for(const path of await sources(new URL('../e2e/',import.meta.url)))mocks+=checkAuthFixture(await readFile(path,'utf8'),path.pathname);assert.ok(mocks>0,'auth fixture scan must not silently find no mocked identities');
});

test('auth fixture guard admits only reviewed error-only native verification faults with real success passthrough',()=>{
 assert.equal(checkAuthFixture(verificationErrorOnlyRoute,'native 503'),0);
 for(const invalid of [verificationErrorOnlyRoute.replace('status:503','status:200'),verificationErrorOnlyRoute.replace('status:503,',''),verificationErrorOnlyRoute.replace("{error:'SIMULATED verification unavailable'}",'{user}'),verificationErrorOnlyRoute.replace('route.continue()','route.fulfill({json:{user}})'),verificationErrorOnlyRoute+verificationErrorOnlyRoute])assert.throws(()=>checkAuthFixture(invalid,'unreviewed fault/success substitution'));
 const user="const user={id:'u',name:'User',guest:false};if(path==='/api/auth/me')data={user};";
 assert.equal(checkAuthFixture(verificationErrorOnlyRoute+user,'fault plus valid mock'),1);
 assert.throws(()=>checkAuthFixture(verificationErrorOnlyRoute+user.replace(',guest:false',''),'fault cannot exempt a successful fixture'));
});

test('auth fixture guard distinguishes exact read-only native response observation from unreviewed callbacks',()=>{
 const observer="const verified=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/auth/me'&&response.status()===200);";
 assert.equal(checkAuthFixture(observer,'native response'),0);
 for(const invalid of [observer.replace('===200','===201'),observer.replace('response.status()===200','(route.fulfill({json:{user}}),true)'),observer.replace('page.waitForResponse','fake.waitForResponse')])assert.throws(()=>checkAuthFixture(invalid,'unreviewed response observer'));
});

test('auth fixture guard rejects absent/nonboolean guest and unknown route, response or nested-user shapes',()=>{
 const fixture="const user={id:'u',name:'User',guest:false};if(path==='/api/auth/me')data={user};";
 assert.equal(checkAuthFixture(fixture,'valid'),1);assert.equal(checkAuthFixture(fixture.replace('guest:false','guest:true'),'intended guest'),1);
 for(const invalid of [fixture.replace(',guest:false',''),fixture.replace('guest:false',"guest:'false'"),fixture.replace('path===','other==='),fixture.replace('data={user}','data=makeUser()'),fixture.replace("id:'u'","id:{value:'u'}")])assert.throws(()=>checkAuthFixture(invalid,'invalid'));
 assert.equal(checkAuthFixture("const me=await page.request.get('/api/auth/me');",'real server'),0);
 const stateful="const user={id:'u',name:'User',guest:false};let sessionUser=newUser?null:user;if(path==='/api/auth/me')data={user:sessionUser};else if(path==='/api/auth/guest'&&route.request().method()==='POST'){user.guest=true;sessionUser=user;data={user};}";
 assert.equal(checkAuthFixture(stateful,'reviewed stateful fixture'),1);assert.throws(()=>checkAuthFixture(stateful.replace('sessionUser=user;',''),'missing guest identity publication'));assert.throws(()=>checkAuthFixture(stateful.replace('user.guest=true;',''),'wrong guest contract'));assert.throws(()=>checkAuthFixture(fixture.replace("'/api/auth/me'","'**/api/auth/me'"),'unknown glob route'));
 const logout="const user={id:'u',name:'User',guest:false};let loggedOut=false;if(path==='/api/auth/logout'){loggedOut=true;return route.fulfill({json:{user:null}});}if(path==='/api/auth/me')data={user:loggedOut?null:user};";
 assert.equal(checkAuthFixture(logout,'reviewed logout fixture'),1);
 for(const invalid of [logout.replace('loggedOut=false','loggedOut=true'),logout.replace('loggedOut=true;return','return'),logout.replace('json:{user:null}','json:{user}'),logout.replace('data={user:','value={user:'),logout+'loggedOut=false;'])assert.throws(()=>checkAuthFixture(invalid,'invalid logout transition'));
});

test('first-visit bootstrap guard requires anonymous start and exact single guest identity publication',()=>{
 const fixture="const user={id:'new',name:'New guest',guest:true};let authenticated=false,overflow=false;if(path==='/api/auth/guest'&&request.method()==='POST'){\n   keep(guestPosts,{path,body:request.postDataJSON()});authenticated=true;return route.fulfill({json:{user}});\n  }if(path==='/api/auth/me')value={user:authenticated?user:null};";
 assert.equal(checkAuthFixture(fixture,'reviewed first visit'),1);
 for(const invalid of [fixture.replace('authenticated=false','authenticated=true'),fixture.replace('authenticated=true;return','return'),fixture.replace("method()==='POST'","method()==='GET'"),fixture.replace('guest:true','guest:false'),fixture+'authenticated=false;'])assert.throws(()=>checkAuthFixture(invalid,'invalid first visit'));
});

test('phase guest reconciliation guard admits only reviewed flat identities, exact transitions and auth response',()=>{
 const fixture="import {referencePipelinePostKind} from './helpers/reference-pipeline-post-policy.js';const user={id:'original-'+layout,name:'Original '+layout,guest:false};const guest={id:'new-guest-'+layout,name:'New guest '+layout,guest:true};let phase='signed-in';const kind=referencePipelinePostKind(path,body,{phase,workspaceId:work.id});if(kind==='logout'){loggedOut=true;phase='signed-out';return route.fulfill({json:{user:null}});}if(kind==='guest'){guestCreated=true;phase='guest';return route.fulfill({json:{user:guest}});}if(path==='/api/auth/me'){const current=phase==='guest'?guest:phase==='signed-out'?null:user;bounded(authReads,{phase,userId:current?.id??null,name:current?.name??null,guest:current?.guest??null});data={user:current};}";
 assert.equal(checkAuthFixture(fixture,'reviewed phased guest'),1);
 for(const invalid of [fixture.replace('guest:true','guest:false'),fixture.replace('guest:true',"guest:'true'"),fixture.replace("id:'new-guest-'+layout","id:{value:'guest'}"),fixture.replace("name:'New guest '+layout","name:null"),fixture.replace("phase='signed-in'","phase='guest'"),fixture.replace("phase='signed-out';",''),fixture.replace('json:{user:guest}','json:{user}'),fixture.replace('json:{user:null}','json:{user:guest}'),fixture.replace('data={user:current}','data={user}'),fixture.replace('referencePipelinePostKind(path,body,{phase,workspaceId:work.id})','loosePostPolicy(path)'),fixture+"phase='signed-in';"])
  assert.throws(()=>checkAuthFixture(invalid,'unreviewed phase guest'));
});


test('reviewed first-visit guest handshake has identical LF and CRLF contract and still rejects altered publication',()=>{
 const source="const user={id:'guest',name:'Guest',guest:true};let authenticated=false,overflow=false;"+
  "if(path==='/api/auth/guest'&&request.method()==='POST'){\n   keep(guestPosts,{path,body:request.postDataJSON()});authenticated=true;return route.fulfill({json:{user}});\n  }"+
  "if(path==='/api/auth/me')value={user:authenticated?user:null};";
 assert.equal(checkAuthFixture(source,'LF guest handshake'),1);
 assert.equal(checkAuthFixture(source.replace(/\n/g,'\r\n'),'CRLF guest handshake'),1);
 for(const invalid of [source.replace('authenticated=true','authenticated=false'),source.replace('json:{user}','json:{user:null}'),source.replace('guest:true','guest:false')])assert.throws(()=>checkAuthFixture(invalid,'changed guest publication'));
});
