import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installStructureRoutes} from '../server/structure-routes.js';

function fixture(overrides={}){
 const routes=[],calls=[],w={id:'w',owner:'owner',alphafoldJobs:[{id:'j',userId:'submitter'}],proteinSearchJobs:[{id:'s'}]},db={workspaces:{w}},authorize=()=>{},limited=()=>{};
 const deps={authorize,limited,workspace:req=>{calls.push(['workspace',req]);return w;},alphaFoldConfig:()=>({providerIdentity:'provider-1'}),lookupAlphaFold:async accession=>({accession}),lookupAlphaFoldCoordinates:async(accession,entryId)=>({accession,entryId}),recordStructureCorrespondence:async(work,body,persist)=>{await persist();return {body};},retrieveStructureEvidence:async(work,body,persist)=>{await persist();return {body};},dispatchComputation:async options=>{calls.push(['dispatch',options]);return options.execute();},submitAlphaFoldJob:async(...args)=>{calls.push(['submitAF',...args]);return {id:'created'};},pollAlphaFoldJob:async(...args)=>{calls.push(['pollAF',...args]);return {id:'j',status:'completed'};},reconcileComputationJob:(...args)=>{calls.push(['reconcile',...args]);return true;},save:async scope=>{calls.push(['save',scope]);},cancelAlphaFoldJob:async(work,id,persist)=>{await persist();return {id,status:'cancelled'};},submitProteinSearch:async(...args)=>{calls.push(['submitSearch',...args]);return {id:'search-created'};},pollProteinSearch:async(...args)=>{calls.push(['pollSearch',...args]);return {id:'s',status:'completed'};},getDatabase:()=>db,...overrides};
 installStructureRoutes({get:(path,...handlers)=>routes.push({method:'get',path,handlers}),post:(path,...handlers)=>routes.push({method:'post',path,handlers})},deps);
 return {routes,calls,w,db,deps,async invoke(method,path,patch={}){const route=routes.find(r=>r.method===method&&r.path===path);assert.ok(route,path);const req={params:{id:'w',jobId:'j',accession:'P123'},query:{entryId:'entry'},auth:{userId:'submitter'},body:{input:{sequence:'ACGT'},computation:{consent:true},sequence:'MPEPTIDE',email:'test@example.org'},...patch},res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;}};await route.handlers.at(-1)(req,res);return {req,res};}};
}

test('installer preserves all fourteen route registrations, order and middleware identity',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>[r.method,r.path]),[['get','/api/alphafold/config'],['get','/api/alphafold/database/:accession'],['get','/api/alphafold/database/:accession/structure'],['get','/api/workspaces/:id/structure-evidence'],['get','/api/workspaces/:id/structure-correspondences'],['post','/api/workspaces/:id/structure-correspondences'],['post','/api/workspaces/:id/structure-evidence'],['get','/api/workspaces/:id/alphafold/jobs'],['post','/api/workspaces/:id/alphafold/jobs'],['get','/api/workspaces/:id/alphafold/jobs/:jobId'],['post','/api/workspaces/:id/alphafold/jobs/:jobId/cancel'],['get','/api/workspaces/:id/alphafold/similarity'],['post','/api/workspaces/:id/alphafold/similarity'],['get','/api/workspaces/:id/alphafold/similarity/:jobId']]);
 const unlimited=new Set([0,3,4,7,11]);for(const [i,route] of f.routes.entries()){assert.equal(route.handlers[0],f.deps.authorize);assert.equal(route.handlers.length,unlimited.has(i)?2:3);if(!unlimited.has(i))assert.equal(route.handlers[1],f.deps.limited);}
});

test('installed database and workspace reads preserve arguments, defaults and original collection identity',async()=>{
 const f=fixture();assert.deepEqual((await f.invoke('get','/api/alphafold/config')).res.body,{providerIdentity:'provider-1'});assert.deepEqual((await f.invoke('get','/api/alphafold/database/:accession')).res.body,{accession:'P123'});assert.deepEqual((await f.invoke('get','/api/alphafold/database/:accession/structure')).res.body,{accession:'P123',entryId:'entry'});
 for(const [path,key] of [['structure-evidence','structureEvidence'],['structure-correspondences','structureCorrespondences'],['alphafold/jobs','alphafoldJobs'],['alphafold/similarity','proteinSearchJobs']]){delete f.w[key];assert.deepEqual((await f.invoke('get','/api/workspaces/:id/'+path)).res.body,[]);f.w[key]=[{id:'kept'}];assert.equal((await f.invoke('get','/api/workspaces/:id/'+path)).res.body,f.w[key]);}
 for(const path of ['structure-evidence','structure-correspondences']){const {req,res}=await f.invoke('post','/api/workspaces/:id/'+path);assert.equal(res.body.body,req.body);assert.deepEqual(f.calls.filter(c=>c[0]==='save').at(-1),['save',{workspaceIds:['w']}]);}
});

test('installed submissions preserve authorization envelope, provider identity, execute arguments and scoped persistence',async()=>{
 for(const [path,action,provider,kind] of [['jobs','alphafold3','configured-af3','submitAF'],['similarity','protein-similarity','embl-ebi-blastp','submitSearch']]){const f=fixture(),{req,res}=await f.invoke('post','/api/workspaces/:id/alphafold/'+path);assert.equal(res.code,202);const options=f.calls.find(c=>c[0]==='dispatch')[1];assert.equal(options.workspace,f.w);assert.equal(options.userId,'submitter');assert.equal(options.action,action);assert.equal(options.provider,provider);assert.equal(options.authorization,req.body.computation);assert.deepEqual(options.input,path==='jobs'?{input:req.body.input,providerIdentity:'provider-1'}:{sequence:req.body.sequence,email:req.body.email});const submit=f.calls.find(c=>c[0]===kind);assert.equal(submit[1],f.w);assert.equal(submit[2],req.body);assert.equal(submit[3],'submitter');assert.equal(submit[4],options.persist);await options.persist();assert.deepEqual(f.calls.at(-1),['save',{workspaceIds:['w']}]);}
});

test('installed job polls preserve reconciliation-dependent persistence and propagate service failures',async()=>{
 for(const path of ['jobs','similarity']){const f=fixture(),{res}=await f.invoke('get','/api/workspaces/:id/alphafold/'+path+'/:jobId');assert.equal(res.body.status,'completed');assert.equal(f.calls.filter(c=>c[0]==='save').length,1);const unchanged=fixture({reconcileComputationJob:()=>false});await unchanged.invoke('get','/api/workspaces/:id/alphafold/'+path+'/:jobId');assert.equal(unchanged.calls.filter(c=>c[0]==='save').length,0);}
 const error=Error('provider unavailable'),f=fixture({lookupAlphaFold:async()=>{throw error;}});await assert.rejects(f.invoke('get','/api/alphafold/database/:accession'),value=>value===error);
});

test('installed cancellation retains not-found, submitter/owner gates and reconcile-before-save ordering',async()=>{
 const path='/api/workspaces/:id/alphafold/jobs/:jobId/cancel',f=fixture();assert.equal((await f.invoke('post',path,{params:{jobId:'missing'}})).res.code,404);assert.equal((await f.invoke('post',path,{auth:{userId:'outsider'}})).res.code,403);assert.equal(f.calls.filter(c=>c[0]==='save').length,0);
 for(const userId of ['submitter','owner']){const {res}=await f.invoke('post',path,{auth:{userId}});assert.equal(res.body.status,'cancelled');const reconcile=f.calls.findLastIndex(c=>c[0]==='reconcile'),save=f.calls.findLastIndex(c=>c[0]==='save');assert.ok(reconcile<save);assert.equal(f.calls[reconcile][2],f.w.alphafoldJobs[0]);}
});

test('installed protein-search cap reads live database across all workspaces without filtering terminal semantics',async()=>{
 let current={workspaces:{}},f=fixture({getDatabase:()=>current});await f.invoke('post','/api/workspaces/:id/alphafold/similarity');current={workspaces:{other:{proteinSearchJobs:Array.from({length:30},()=>({status:'cancelled'}))}}};const capped=await f.invoke('post','/api/workspaces/:id/alphafold/similarity');assert.equal(capped.res.code,429);assert.match(capped.res.body.error,/Thirty protein searches/);assert.equal(f.calls.filter(c=>c[0]==='dispatch').length,1);current.workspaces.other.proteinSearchJobs[0].status='completed';await f.invoke('post','/api/workspaces/:id/alphafold/similarity');assert.equal(f.calls.filter(c=>c[0]==='dispatch').length,2);
});

test('index keeps structure registration between computation policies and research artifact routes',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),before=source.indexOf('installComputationPolicyRoutes(app,'),seam=source.indexOf('installStructureRoutes(app,'),after=source.indexOf('installResearchArtifactRoutes(app,');assert.ok(before>=0&&before<seam&&seam<after);assert.match(source.slice(seam,after),/getDatabase:\(\)=>db/);assert.equal((source.match(/installStructureRoutes\(app,/g)||[]).length,1);
});
