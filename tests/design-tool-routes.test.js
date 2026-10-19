import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installDesignToolRoutes} from '../server/design-tool-routes.js';

function fixture(){
 const routes=[],calls=[],authorize=()=>{},limited=()=>{},w={id:'A',state:{sequence:'ACGT'}};
 const deps={authorize,limited,discoverGuides:(...args)=>{calls.push(['guides',...args]);return 'guides';},primerCandidates:body=>{calls.push(['primers',body]);return 'primers';},executeSolver:async(...args)=>{calls.push(['solver',...args]);return 'solved';},workspace:req=>{calls.push(['workspace',req]);return w;},optimizationExecutionContext:state=>{calls.push(['context',state]);return {source:'canonical'};},dispatchComputation:async input=>{calls.push(['dispatch',input]);return 'dispatched';},save:async input=>calls.push(['save',input])};
 installDesignToolRoutes({post:(...args)=>routes.push(args)},deps);
 const values=[],invoke=(index,req)=>routes[index].at(-1)(req,{json:value=>values.push(value)});
 return {routes,calls,deps,w,values,invoke};
}
test('design registration preserves route order and exact middleware identities',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>r[0]),['/api/guides','/api/primers','/api/optimize/:kind']);
 f.routes.forEach(r=>assert.equal(r[1],f.deps.authorize));assert.equal(f.routes[2][2],f.deps.limited);assert.deepEqual(f.routes.map(r=>r.length),[3,3,4]);
});
test('guide/primer handlers retain exact input and response forwarding',()=>{
 const f=fixture(),body={sequence:'ACGT',offset:23,target:'x',chrom:'chr11',extra:true};f.invoke(0,{body});f.invoke(1,{body});
 assert.deepEqual(f.calls,[['guides','ACGT',23,'x','chr11'],['primers',body]]);assert.equal(f.calls[1][1],body);assert.deepEqual(f.values,['guides','primers']);
});
test('unowned optimizer retains explicit-user policy and strips computation from solver input',async()=>{
 for(const computation of [undefined,{}, {trigger:'user'}]){const f=fixture();await f.invoke(2,{body:{sequence:'ACGT',computation},params:{kind:'codon'}});assert.deepEqual(f.calls,[['solver','codon',{sequence:'ACGT'}]]);assert.deepEqual(f.values,['solved']);}
 const f=fixture();await assert.rejects(f.invoke(2,{body:{computation:{trigger:'automatic'}},params:{kind:'codon'}}),error=>error.status===400&&error.message==='Policy computation requires an owning workspace.');assert.equal(f.calls.length,0);
});
test('owned optimizer preserves request authorization, shared context, execution and scoped persistence',async()=>{
 const f=fixture(),computation={workspaceId:'A',trigger:'automatic',invocation:'intent'},req={body:{sequence:'ACGT',computation},params:{kind:'codon',old:'retained-on-original'},auth:{userId:'u'}};
 await f.invoke(2,req);const contextReq=f.calls[0][1];assert.equal(Object.getPrototypeOf(contextReq),req);assert.deepEqual(contextReq.params,{id:'A'});assert.deepEqual(req.params,{kind:'codon',old:'retained-on-original'});
 const dispatched=f.calls.find(([name])=>name==='dispatch')[1];assert.equal(dispatched.workspace,f.w);assert.equal(dispatched.authorization,computation);assert.equal(dispatched.context,dispatched.dispatchContext);assert.equal(dispatched.userId,'u');assert.equal(dispatched.invocation,'intent');assert.equal(dispatched.action,'optimization');assert.equal(dispatched.provider,'local-optimizer');assert.deepEqual(dispatched.input,{kind:'codon',input:{sequence:'ACGT'}});
 assert.equal(await dispatched.execute(),'solved');await dispatched.persist();assert.deepEqual(f.calls.slice(-2),[['solver','codon',{sequence:'ACGT'}],['save',{workspaceIds:['A']}]]);assert.deepEqual(f.values,['dispatched']);
});
test('bootstrap registers design routes once between reference routes and ancestry endpoint',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),token='installDesignToolRoutes(app,';const at=source.indexOf(token);assert.ok(at>source.indexOf('installGenomeReferenceRoutes(app,'));assert.equal(source.indexOf(token,at+1),-1);assert.ok(at<source.indexOf("app.get('/api/ancestry/classifier'"));assert.doesNotMatch(source,/app\.post\("\/api\/(?:guides|primers|optimize)/);
});
