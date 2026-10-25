import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),nodes=new Map();
function walk(node){if(!node||typeof node!=='object')return;if(node.type==='FunctionDeclaration'&&['accountPreparationOwnerCurrent','changeAuthField','changeAuthMode'].includes(node.id?.name))nodes.set(node.id.name,node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}walk(ast);assert.equal(nodes.size,3);
const actual=new Function('env','with(env){'+[...nodes.values()].map(node=>source.slice(node.start,node.end)).join('\n')+';return {accountPreparationOwnerCurrent,changeAuthField,changeAuthMode};}');

// Actual App callbacks/current predicate and actual modal-session kernel.
// React setters are controlled synchronous publication boundaries here; the
// companion mounted cases exercise real React/useModalSession/Account together.
function fixture({actor='SIMULATED-account',afterField,afterMode,readModal}={}){
 const owner={phase:'verified',userId:actor},authIdentity={current:owner},statusIdentity={current:{userId:actor}},session=createModalSession(modalOwnerKey(actor,null)),setters=[];
 let fields={name:'Private',email:'private@example.test',password:'retained password'},mode='register',captures=0;
 const env={authIdentity,statusIdentity,user:actor===null?null:{id:actor},captureModalSession:()=>{captures++;return session.capture();},isCurrentModalSession:token=>readModal?readModal(token,{session,authIdentity,owner}):session.isCurrent(token),setModal:value=>{session.intent();setters.push(['modal',typeof value==='function'?value('auth'):value]);},setAuth:fn=>{fields=fn(fields);setters.push(['field']);afterField?.({session,authIdentity,owner});},setAuthMode:value=>{mode=value;setters.push(['mode',value]);afterMode?.({session,authIdentity,owner});}};
 return {...actual(env),owner,authIdentity,statusIdentity,session,setters,expected:()=>({owner,session:session.capture()}),get fields(){return fields;},get mode(){return mode;},get captures(){return captures;}};
}

for(const kind of ['mode','field'])test(`actual ${kind} successor keeps original modal invalidation and exact current receipt`,()=>{
 const f=fixture(),expected=f.expected(),reply=kind==='mode'?f.changeAuthMode('login',expected):f.changeAuthField('email','new@example.test',expected);
 assert.equal(reply.owner,f.owner);assert.equal(reply.previousSession,expected.session);assert.notEqual(reply.session,expected.session);assert.equal(f.session.isCurrent(expected.session),false);assert.equal(f.session.isCurrent(reply.session),true);assert.equal(f.captures,2,'only prior and deliberately issued successor are captured');
 assert.deepEqual(f.setters,kind==='mode'?[['modal','auth'],['mode','login']]:[['modal','auth'],['field']]);if(kind==='field')assert.equal(f.fields.email,'new@example.test');else assert.equal(f.mode,'login');
});
for(const kind of ['mode','field'])for(const mismatch of ['owner','prior','pending','unknown'])test(`actual ${kind} rejects ${mismatch} before any preparation publication`,()=>{
 const f=fixture(),expected=f.expected();if(mismatch==='owner')expected.owner={...f.owner};if(mismatch==='prior')expected.session={};if(mismatch==='pending'||mismatch==='unknown')f.owner.phase=mismatch;
 assert.equal(kind==='mode'?f.changeAuthMode('login',expected):f.changeAuthField('email','must-not-apply',expected),null);assert.deepEqual(f.setters,[]);assert.equal(f.fields.email,'private@example.test');assert.equal(f.mode,'register');
});
for(const kind of ['mode','field'])test(`actual ${kind} preserves legacy omitted-metadata callback behavior`,()=>{
 const f=fixture();assert.equal(kind==='mode'?f.changeAuthMode('login'):f.changeAuthField('name','Legacy name'),undefined);assert.equal(f.captures,0);assert.deepEqual(f.setters,kind==='mode'?[['modal','auth'],['mode','login']]:[['modal','auth'],['field']]);
});
for(const kind of ['mode','field'])test(`actual ${kind} supports verified no-user preparation without creating actor authority`,()=>{
 const f=fixture({actor:null}),expected=f.expected();assert.equal(f.accountPreparationOwnerCurrent(f.owner),true);const reply=kind==='mode'?f.changeAuthMode('login',expected):f.changeAuthField('email','login@example.test',expected);assert.equal(reply.owner,f.owner);assert.equal(f.owner.userId,null);assert.equal(f.session.isCurrent(reply.session),true);
});
for(const kind of ['mode','field'])test(`actual ${kind} denies a successor after setter triggers a newer modal`,()=>{
 const f=fixture({[kind==='mode'?'afterMode':'afterField']:({session})=>session.intent()}),expected=f.expected();const reply=kind==='mode'?f.changeAuthMode('login',expected):f.changeAuthField('email','accepted-before-replacement',expected);assert.equal(reply,null);assert.equal(f.captures,2,'do not recapture the unrelated newest modal');assert.equal(f.session.isCurrent(expected.session),false);
});
test('actual parent rejects owner replacement reentrant from its modal reader before setters',()=>{
 const f=fixture({readModal:(token,{session,authIdentity})=>{const wasCurrent=session.isCurrent(token);authIdentity.current={phase:'verified',userId:'SIMULATED-B'};return wasCurrent;}});
 assert.equal(f.changeAuthMode('login',f.expected()),null);assert.deepEqual(f.setters,[]);
});
test('actual parent rejects owner replacement after an admitted credential edit without promoting a new scope',()=>{
 const f=fixture({afterField:({authIdentity})=>{authIdentity.current={phase:'verified',userId:'SIMULATED-B'};}}),expected=f.expected();assert.equal(f.changeAuthField('name','Accepted A edit',expected),null);assert.equal(f.captures,2);assert.equal(f.authIdentity.current.userId,'SIMULATED-B');
});
test('actual parent same-account modal ABA cannot revive its captured initial request',()=>{
 const f=fixture(),expected=f.expected();f.session.intent();f.session.intent();assert.equal(f.changeAuthMode('login',expected),null);assert.deepEqual(f.setters,[]);
});
test('actual parent account A-B-A uses a fresh session owner rather than borrowing the original A',()=>{
 const f=fixture(),old=f.expected();f.authIdentity.current={phase:'verified',userId:'SIMULATED-B'};f.session.observeOwner(modalOwnerKey('SIMULATED-B',null));f.authIdentity.current={phase:'verified',userId:'SIMULATED-account'};f.session.observeOwner(modalOwnerKey('SIMULATED-account',null));
 assert.equal(f.changeAuthMode('login',old),null);assert.deepEqual(f.setters,[]);const current=f.authIdentity.current,reply=f.changeAuthMode('login',{owner:current,session:f.session.capture()});assert.equal(reply.owner,current);assert.equal(f.session.isCurrent(reply.session),true);
});
