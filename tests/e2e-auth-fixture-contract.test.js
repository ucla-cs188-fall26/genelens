import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

// Deliberately restricted source contract, not a general JavaScript parser.
// A new route/response/user shape must be reviewed and added explicitly rather
// than silently falling outside a loose regex that only finds valid fixtures.
const flatUser=/\buser\s*=\s*(\{(?:(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|[^{}'"`])*\})/g;
export function checkAuthFixture(source,label){
 let mocks=0;
 const endpoints=[...source.matchAll(/(['"])\/api\/auth\/me\1/g)];
 assert.equal(endpoints.length,[...source.matchAll(/\/api\/auth\/me/g)].length,`${label}: unreviewed nonliteral/glob auth/me shape`);
 for(const match of endpoints){
  const before=source.slice(Math.max(0,match.index-60),match.index),after=source.slice(match.index+match[0].length);
  if(/\.request\.get\(\s*$/.test(before))continue; // Real server identity, not a fixture.
  assert.match(before,/(?:path|p)\s*===\s*$/,`${label}: unreviewed auth/me call shape`);
  assert.match(after,/^\s*\)\s*(?:data|json|value)\s*=\s*\{\s*user(?:\s*:\s*sessionUser)?\s*\}/,`${label}: unreviewed auth/me response shape`);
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
 return mocks;
}
async function sources(directory){const result=[];for(const entry of await readdir(directory,{withFileTypes:true})){const path=new URL(entry.name+(entry.isDirectory()?'/':''),directory);if(entry.isDirectory())result.push(...await sources(path));else if(entry.isFile()&&entry.name.endsWith('.js'))result.push(path);}return result;}

test('every mocked e2e auth/me branch and helper uses reviewed publicUser guest contract',async()=>{
 let mocks=0;for(const path of await sources(new URL('../e2e/',import.meta.url)))mocks+=checkAuthFixture(await readFile(path,'utf8'),path.pathname);assert.ok(mocks>0,'auth fixture scan must not silently find no mocked identities');
});

test('auth fixture guard rejects absent/nonboolean guest and unknown route, response or nested-user shapes',()=>{
 const fixture="const user={id:'u',name:'User',guest:false};if(path==='/api/auth/me')data={user};";
 assert.equal(checkAuthFixture(fixture,'valid'),1);assert.equal(checkAuthFixture(fixture.replace('guest:false','guest:true'),'intended guest'),1);
 for(const invalid of [fixture.replace(',guest:false',''),fixture.replace('guest:false',"guest:'false'"),fixture.replace('path===','other==='),fixture.replace('data={user}','data=makeUser()'),fixture.replace("id:'u'","id:{value:'u'}")])assert.throws(()=>checkAuthFixture(invalid,'invalid'));
 assert.equal(checkAuthFixture("const me=await page.request.get('/api/auth/me');",'real server'),0);
 const stateful="const user={id:'u',name:'User',guest:false};let sessionUser=newUser?null:user;if(path==='/api/auth/me')data={user:sessionUser};else if(path==='/api/auth/guest'&&route.request().method()==='POST'){user.guest=true;sessionUser=user;data={user};}";
 assert.equal(checkAuthFixture(stateful,'reviewed stateful fixture'),1);assert.throws(()=>checkAuthFixture(stateful.replace('sessionUser=user;',''),'missing guest identity publication'));assert.throws(()=>checkAuthFixture(stateful.replace('user.guest=true;',''),'wrong guest contract'));assert.throws(()=>checkAuthFixture(fixture.replace("'/api/auth/me'","'**/api/auth/me'"),'unknown glob route'));
});
