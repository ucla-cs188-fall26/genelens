import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installWorkspaceResearchRoutes,installResearchArtifactRoutes} from '../server/research-routes.js';

function fixture(overrides={}){
 const routes=[],calls=[],w={id:'workspace'},authorize=()=>{},limited=()=>{},deps={authorize,limited,workspace:req=>{calls.push(['workspace',req]);return w;},cancelResearch:async(...args)=>{calls.push(['cancel',...args]);return {cancelled:true};},dispatchComputation:async options=>{calls.push(['dispatch',options]);return options.execute();},save:async scope=>{calls.push(['save',scope]);},runResearch:async(...args)=>{calls.push(['run',...args]);return {ok:true};},researchArtifacts:async()=>{calls.push(['artifacts']);return [{name:'manifest.json'}];},artifactPath:async(...args)=>{calls.push(['path',...args]);return '/validated/artifact.json';},...overrides};
 const app={get:(path,...handlers)=>routes.push({method:'get',path,handlers}),post:(path,...handlers)=>routes.push({method:'post',path,handlers})};installWorkspaceResearchRoutes(app,deps);installResearchArtifactRoutes(app,deps);
 return {routes,calls,w,deps,async invoke(method,path,patch={}){const route=routes.find(r=>r.method===method&&r.path===path);assert.ok(route,path);const req={params:{kind:'solver',runId:'run-original',file:'manifest.json',set:'dataset-v1'},auth:{userId:'actor'},body:{input:{sequence:'ACGT'},runId:'issued-run',computation:{requestId:'must-be-overridden',consent:true}},...patch},res={code:200,json(body){this.body=body;return this;},sendFile(file){this.file=file;return this;}};await route.handlers.at(-1)(req,res);return {req,res};}};
}

test('research installers preserve six route orders and authorization/rate-limit identities',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>[r.method,r.path]),[['post','/api/workspaces/:id/research/:runId/cancel'],['post','/api/workspaces/:id/research/:kind'],['get','/api/research/artifacts'],['get','/api/research/artifacts/:file'],['get','/api/research/artifact-sets/:set/:file'],['post','/api/research/:kind']]);for(const [index,route] of f.routes.entries()){assert.equal(route.handlers[0],f.deps.authorize);const limited=index===1||index===5;assert.equal(route.handlers.length,limited?3:2);if(limited)assert.equal(route.handlers[1],f.deps.limited);}assert.deepEqual(f.calls,[]);
});

test('installed workspace cancellation delegates original workspace/run and propagates service errors',async()=>{
 const f=fixture(),{res}=await f.invoke('post','/api/workspaces/:id/research/:runId/cancel');assert.deepEqual(res.body,{cancelled:true});assert.deepEqual(f.calls.at(-1),['cancel','workspace','run-original']);assert.equal(f.calls.filter(c=>c[0]==='dispatch'||c[0]==='save').length,0);const error=Error('not cancellable'),broken=fixture({cancelResearch:async()=>{throw error;}});await assert.rejects(broken.invoke('post','/api/workspaces/:id/research/:runId/cancel'),value=>value===error);
});

test('installed workspace research preserves requestId override, computation authorization and scoped execution',async()=>{
 const f=fixture(),{req,res}=await f.invoke('post','/api/workspaces/:id/research/:kind');assert.deepEqual(res.body,{ok:true});const options=f.calls.find(c=>c[0]==='dispatch')[1];assert.equal(options.workspace,f.w);assert.equal(options.userId,'actor');assert.equal(options.action,'research');assert.equal(options.provider,'local-research');assert.equal(options.input.kind,'solver');assert.equal(options.input.input,req.body.input);assert.deepEqual(options.authorization,{requestId:'issued-run',consent:true});assert.equal(req.body.computation.requestId,'must-be-overridden');assert.deepEqual(f.calls.at(-1),['run','solver',req.body.input,{workspaceId:'workspace',runId:'issued-run'}]);await options.persist();assert.deepEqual(f.calls.at(-1),['save',{workspaceIds:['workspace']}]);
});

test('installed artifact routes forward canonical inventory and validated single/set file paths',async()=>{
 const f=fixture();assert.deepEqual((await f.invoke('get','/api/research/artifacts')).res.body,[{name:'manifest.json'}]);assert.deepEqual(f.calls.at(-1),['artifacts']);for(const [route,args] of [['/api/research/artifacts/:file',['manifest.json']],['/api/research/artifact-sets/:set/:file',['manifest.json','dataset-v1']]]){const {res}=await f.invoke('get',route);assert.equal(res.file,'/validated/artifact.json');assert.deepEqual(f.calls.at(-1),['path',...args]);}const error=Error('unsafe artifact'),broken=fixture({artifactPath:async()=>{throw error;}});await assert.rejects(broken.invoke('get','/api/research/artifacts/:file'),value=>value===error);
});

test('installed general research preserves full body contract without fabricating workspace dispatch context',async()=>{
 const f=fixture(),{req,res}=await f.invoke('post','/api/research/:kind');assert.deepEqual(res.body,{ok:true});assert.deepEqual(f.calls,[['run','solver',req.body]]);assert.equal(f.calls[0][2],req.body);const error=Error('research failed'),broken=fixture({runResearch:async()=>{throw error;}});await assert.rejects(broken.invoke('post','/api/research/:kind'),value=>value===error);
});

test('index preserves separated research registration positions and same automatic service owner',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),copy=source.indexOf('installWorkspaceImportRoutes(app,'),workspace=source.indexOf('installWorkspaceResearchRoutes(app,'),conflict=source.indexOf('installWorkspaceConflictRoutes(app,'),structure=source.indexOf('installStructureRoutes(app,'),artifacts=source.indexOf('installResearchArtifactRoutes(app,'),recorder=source.indexOf('const recordModelEvent=createWorkspaceModelEventRecorder(');assert.ok(copy>=0&&copy<workspace&&workspace<conflict);assert.ok(structure<artifacts&&artifacts<recorder);for(const installer of ['installWorkspaceResearchRoutes','installResearchArtifactRoutes'])assert.equal((source.match(new RegExp(installer+'\\(app,','g'))||[]).length,1);assert.match(source,/solve:executeSolver,research:runResearch/);assert.match(source.slice(workspace,conflict),/cancelResearch,dispatchComputation,save,runResearch/);assert.match(source.slice(artifacts,recorder),/researchArtifacts,artifactPath,runResearch/);
});
