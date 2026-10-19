import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHttpRequestPolicy} from '../server/http-request-policy.js';
function fixture(){let time=100,environment={};const rates=new Map(),policy=createHttpRequestPolicy({port:8123,rates,readEnvironment:()=>environment,now:()=>time});return {...policy,rates,setTime:value=>time=value,setEnvironment:value=>environment=value};}
function response(){return {headers:{},statusCode:200,setHeader(key,value){this.headers[key]=value;},status(code){this.statusCode=code;return this;},json(value){this.body=value;return this;},cookie(...args){this.cookies??=[];this.cookies.push(args);}};}
test('origin allowlist preserves absent origin, exact local addresses and dynamic public environment',()=>{
 const f=fixture();for(const origin of [undefined,'','http://localhost:8123','http://127.0.0.1:8123','http://localhost:5173','http://127.0.0.1:5173'])assert.equal(f.allowedOrigin(origin),true);
 for(const origin of ['null','https://localhost:8123','http://localhost:8123.evil','https://public.example'])assert.equal(f.allowedOrigin(origin),false);
 f.setEnvironment({PUBLIC_ORIGIN:'https://public.example'});assert.equal(f.allowedOrigin('https://public.example'),true);f.setEnvironment({});assert.equal(f.allowedOrigin('https://public.example'),false);
});
test('security middleware denies before next/cache and retains exact success headers',()=>{
 const f=fixture();let next=0;const denied=response();f.securityHeaders({headers:{origin:'https://foreign'},path:'/api/workspaces'},denied,()=>next++);
 assert.equal(next,0);assert.equal(denied.statusCode,403);assert.deepEqual(denied.body,{error:'Origin not allowed.'});assert.deepEqual(denied.headers,{'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'});
 for(const path of ['/api/workspaces','/api','/']){const res=response();f.securityHeaders({headers:{},path},res,()=>next++);assert.equal(res.headers['Cache-Control'],path==='/api/workspaces'?'no-store':undefined);assert.equal(res.headers['Referrer-Policy'],'same-origin');}assert.equal(next,3);
});
test('rate limit retains shared map identity, exact thirty requests and strict rollover boundary',()=>{
 const f=fixture(),req={ip:'ip',path:'/api/auth/guest'};let next=0;
 for(let i=0;i<30;i++)f.limited(req,response(),()=>next++);assert.equal(next,30);const original=f.rates.get('ip:/api/auth/guest');
 f.setTime(60100);const denied=response();f.limited(req,denied,()=>next++);assert.equal(denied.statusCode,429);assert.equal(next,30);assert.equal(original.count,31);
 f.setTime(60101);const resumed=response();f.limited(req,resumed,()=>next++);assert.equal(next,31);assert.equal(f.rates.get('ip:/api/auth/guest'),original);assert.equal(original.count,1);assert.equal(original.time,60101);
 f.limited({...req,path:'/api/other'},response(),()=>next++);f.limited({...req,ip:'other'},response(),()=>next++);assert.equal(next,33);assert.equal(f.rates.size,3);
});
test('cookie issuance remains explicit, dynamic secure policy and original options/error timing',async()=>{
 const f=fixture(),res=response();assert.equal(res.cookies,undefined);
 await f.issueSession(res,'token');assert.deepEqual(res.cookies,[['biolens','token',{httpOnly:true,sameSite:'strict',secure:false,maxAge:30*86400000,path:'/'}]]);
 f.setEnvironment({COOKIE_SECURE:'1'});await f.issueSession(res,'second');assert.equal(res.cookies[1][2].secure,true);
 const error=Error('cookie failed');await assert.rejects(f.issueSession({cookie(){throw error;}},'third'),value=>value===error);
});
test('server retains parser/security/route ordering and canonical policy wiring',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8');
 const parser=source.indexOf('app.use(express.json('),init=source.indexOf('createHttpRequestPolicy({port,rates,'),registration=source.indexOf('app.use(securityHeaders)'),auth=source.indexOf('installAuthRoutes(app,');
 assert.ok(parser>=0&&parser<init&&init<registration&&registration<auth);assert.match(source,/readEnvironment:\(\)=>process\.env,now:\(\)=>Date\.now\(\)/);assert.match(source,/installAuthRoutes\(app,\{limited,session,publicUser,issueSession,/);assert.match(source,/installWorkspaceSocket\(server,\{[^\n]*allowedOrigin/);
});
