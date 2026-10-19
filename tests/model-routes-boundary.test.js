import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {installModelRoutes} from '../server/model-routes.js';

function fixture(overrides={}){
 const routes=[],calls=[],model={id:'m',status:'running'},w={id:'w',owner:'owner',state:{models:[model]},computationRuns:[{action:'training',jobId:'m',userId:'submitter'}]},user={id:'submitter',name:'Scientist'},authorize=()=>{},limited=()=>{};
 const deps={authorize,limited,workspace:req=>w,progress:models=>models,reconcileComputationJob:(...args)=>{calls.push(['reconcile',...args]);return true;},save:async scope=>{calls.push(['save',scope]);},cancelTraining:async(...args)=>{calls.push(['cancel',...args]);return {id:'m',status:'cancelled'};},recordModelEvent:async(...args)=>{calls.push(['record',...args]);},dispatchComputation:async options=>{calls.push(['dispatch',options]);return options.execute();},startTraining:async(...args)=>{calls.push(['train',...args]);return {id:'new-model',status:'queued'};},runPretrainedRecorded:async options=>{calls.push(['pretrained',options]);return {sequence:'ACGT'};},broadcast:(...args)=>calls.push(['broadcast',...args]),generate:async(...args)=>{calls.push(['generate',...args]);return {sequence:'TT'};},checkpointDirectory:(...args)=>{calls.push(['directory',...args]);return path.join('checkpoints',...args);},...overrides};
 installModelRoutes({get:(route,...handlers)=>routes.push({method:'get',route,handlers}),post:(route,...handlers)=>routes.push({method:'post',route,handlers})},deps);
 return {routes,calls,w,user,model,deps,async invoke(method,route,patch={}){const registered=routes.find(r=>r.method===method&&r.route===route);assert.ok(registered,route);const req={params:{id:'w',modelId:'m'},auth:{userId:user.id,user},body:{modelId:'m',sequence:'ACGT',computation:{consent:true}},...patch},res={code:200,status(code){this.code=code;return this;},json(body){this.body=body;return this;},download(file){this.file=file;return this;}};await registered.handlers.at(-1)(req,res);return {req,res};}};
}

test('installer retains six ordered route and middleware registrations without import-time resources',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>[r.method,r.route]),[['get','/api/workspaces/:id/models'],['post','/api/workspaces/:id/models/:modelId/cancel'],['post','/api/workspaces/:id/train'],['post','/api/workspaces/:id/pretrained-generate'],['post','/api/workspaces/:id/generate'],['get','/api/workspaces/:id/models/:modelId/:file']]);for(const r of f.routes){assert.equal(r.handlers[0],f.deps.authorize);assert.equal(r.handlers.length,r.method==='get'?2:3);if(r.method==='post')assert.equal(r.handlers[1],f.deps.limited);}assert.deepEqual(f.calls,[]);
});

test('installed model list reconciles every progress result and persists only changed workspace',async()=>{
 const f=fixture();f.w.state.models.push({id:'second'});const {res}=await f.invoke('get','/api/workspaces/:id/models');assert.equal(res.body,f.w.state.models);assert.equal(f.calls.filter(c=>c[0]==='reconcile').length,2);assert.deepEqual(f.calls.at(-1),['save',{workspaceIds:['w']}]);const unchanged=fixture({reconcileComputationJob:()=>false});await unchanged.invoke('get','/api/workspaces/:id/models');assert.deepEqual(unchanged.calls,[]);
});

test('installed cancellation keeps absent/role/terminal gates and canonical cloned training callback',async()=>{
 const route='/api/workspaces/:id/models/:modelId/cancel',f=fixture();assert.equal((await f.invoke('post',route,{params:{modelId:'missing'}})).res.code,404);assert.equal((await f.invoke('post',route,{auth:{userId:'other'}})).res.code,403);assert.equal(f.calls.length,0);
 for(const status of ['complete','completed','failed','cancelled','interrupted']){f.model.status=status;assert.equal((await f.invoke('post',route)).res.body,f.model);}assert.equal(f.calls.length,0);f.model.status='running';for(const userId of ['submitter','owner']){await f.invoke('post',route,{auth:{userId,user:f.user}});const args=f.calls.filter(c=>c[0]==='cancel').at(-1);assert.deepEqual(args.slice(1,3),['w','m']);const job={id:'m',metrics:{loss:1}};await args[3](job);const event=f.calls.at(-1);assert.equal(event[0],'record');assert.equal(event[1],f.w);assert.equal(event[2],f.user);assert.equal(event[3],'training');assert.deepEqual(event[4],job);assert.notEqual(event[4],job);job.metrics.loss=9;assert.equal(event[4].metrics.loss,1);}
});

test('installed training keeps authorization envelope, loading/completion recorder and progress persistence',async()=>{
 const f=fixture(),{req,res}=await f.invoke('post','/api/workspaces/:id/train');assert.equal(res.code,202);assert.deepEqual(res.body,{id:'new-model',status:'loading'});const options=f.calls.find(c=>c[0]==='dispatch')[1];assert.equal(options.workspace,f.w);assert.equal(options.userId,'submitter');assert.equal(options.action,'training');assert.equal(options.provider,'local-training');assert.equal(options.authorization,req.body.computation);assert.deepEqual(options.input,{modelId:'m',sequence:'ACGT'});const train=f.calls.find(c=>c[0]==='train');assert.equal(train[1],'w');assert.equal(train[2],options.input);assert.deepEqual(f.calls.find(c=>c[0]==='record').slice(1),[f.w,f.user,'training',{id:'new-model',status:'loading'}]);const completed={id:'new-model',status:'completed'};await train[3](completed);assert.equal(f.calls.at(-1)[4],completed);train[4]({id:'new-model',status:'running'});assert.deepEqual(f.calls.at(-1),['save',{workspaceIds:['w']}]);await options.persist();assert.deepEqual(f.calls.at(-1),['save',{workspaceIds:['w']}]);
});

test('installed pretrained generation forwards canonical document/user/body and scoped save/broadcast',async()=>{
 const f=fixture(),{req,res}=await f.invoke('post','/api/workspaces/:id/pretrained-generate'),options=f.calls[0][1];assert.deepEqual(res.body,{sequence:'ACGT'});assert.equal(options.workspace,f.w);assert.equal(options.user,f.user);assert.equal(options.body,req.body);await options.persist();const message={type:'event'};options.broadcast(message);assert.deepEqual(f.calls.slice(-2),[['save',{workspaceIds:['w']}],['broadcast','w',message]]);
});

test('installed generation preserves input snapshot before mutable provider result and records through shared owner',async()=>{
 const f=fixture({generate:async(id,model,input)=>{input.sequence='changed';return {sequence:'TT'};}}),{req,res}=await f.invoke('post','/api/workspaces/:id/generate');assert.deepEqual(res.body,{sequence:'TT'});const options=f.calls.find(c=>c[0]==='dispatch')[1];assert.equal(options.action,'generation');assert.equal(options.provider,'local-generation');assert.equal(options.authorization,req.body.computation);assert.equal(options.userId,'submitter');const record=f.calls.find(c=>c[0]==='record');assert.deepEqual(record.slice(1),[f.w,f.user,'generation',{sequence:'TT',modelId:'m',input:{modelId:'m',sequence:'ACGT'}}]);assert.equal(req.body.sequence,'ACGT');f.w.state.models=[];await assert.rejects(f.invoke('post','/api/workspaces/:id/generate'),/Training run not found/);const failure=Error('provider failure'),broken=fixture({generate:async()=>{throw failure;}});await assert.rejects(broken.invoke('post','/api/workspaces/:id/generate'),error=>error===failure);assert.equal(broken.calls.filter(c=>c[0]==='record').length,0);
});

test('installed artifact download preserves exact allowlist, workspace model validation and path construction',async()=>{
 const f=fixture(),route='/api/workspaces/:id/models/:modelId/:file';for(const file of ['adapter_model.safetensors','adapter_config.json','metrics.json','dataset.json']){const {res}=await f.invoke('get',route,{params:{modelId:'m',file}});assert.equal(res.file,path.join('checkpoints','w','m',file));}for(const params of [{modelId:'missing',file:'metrics.json'},{modelId:'m',file:'../metrics.json'},{modelId:'m',file:'arbitrary.txt'}]){const {res}=await f.invoke('get',route,{params});assert.equal(res.code,404);assert.deepEqual(res.body,{error:'Artifact not found.'});assert.equal(res.file,undefined);}
});

test('index keeps one model installer after canonical shared recorder before genome routes',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),recorder=source.indexOf('const recordModelEvent=createWorkspaceModelEventRecorder('),call=source.indexOf('installModelRoutes(app,'),after=source.indexOf('installGenomeReferenceRoutes(app,');assert.ok(recorder>=0&&recorder<call&&call<after);assert.equal((source.match(/installModelRoutes\(app,/g)||[]).length,1);assert.match(source.slice(call,after),/cancelTraining,recordModelEvent,dispatchComputation,startTraining/);assert.match(source.slice(0,recorder),/recordModelEvent\(w,user,'training'/);
});
