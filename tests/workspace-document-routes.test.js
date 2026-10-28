import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installWorkspaceCollectionRoutes,installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {initialState,applyAction} from '../shared/model.js';
import {createProjectArchive} from '../shared/project-archive.js';

function fixture(overrides={}){
 let database={users:{u:{id:'u',name:'User'},v:{id:'v',name:'Viewer'}},workspaces:{}},serial=0;const state=initialState(),work={id:'A',owner:'u',members:['u'],roles:{u:'owner'},initial:state,state:structuredClone(state),events:[],revision:0,updatedAt:1},calls=[],routes=[];database.workspaces.A=work;
 const authorize=()=>{},limited=()=>{},deps={authorize,limited,workspace:()=>work,save:async scope=>calls.push(['save',scope]),newWorkspace:(user,name)=>{const initial={...initialState(),name},w={id:'new'+(++serial),owner:user.id,members:[user.id],roles:{[user.id]:'owner'},initial,state:structuredClone(initial),events:[],revision:0};database.workspaces[w.id]=w;calls.push(['new',w]);return w;},summary:w=>({id:w.id,updatedAt:w.updatedAt}),data:w=>w,publicUser:user=>({id:user.id,name:user.name}),broadcast:(...args)=>calls.push(['broadcast',...args]),getDatabase:()=>database,chromosomes:async()=>[],prepareImportedTracks:async()=>({tracks:[]}),...overrides};
 deps.transactInvitation??=async(id,{actor,invite,role})=>{assert.equal(id,work.id);assert.equal(actor,work.owner);await deps.save({workspaceIds:[id]});work.invite=invite;work.inviteRole=role;return {invite,role};};
 // Recorder fixtures model the injected committed service; actual durability is
 // exercised through real HTTP/filesystem in workspace-durable-adapters.test.js.
 deps.durableReads??={list:req=>Object.values(database.workspaces).filter(w=>w.members.includes(req.auth.userId)).map(deps.summary).sort((a,b)=>b.updatedAt-a.updatedAt),detail:(req,res)=>res.json(deps.data(deps.workspace(req))),error:(req,res,status,message)=>res.status(status).json({error:message})};
 const app={get:(path,...handlers)=>routes.push({method:'get',path,handlers}),post:(path,...handlers)=>routes.push({method:'post',path,handlers})};installWorkspaceCollectionRoutes(app,deps);installWorkspaceImportRoutes(app,deps);
 function invoke(method,path,body={}){const route=routes.find(r=>r.method===method&&r.path===path);assert.ok(route,path);const req={params:{id:'A'},auth:{userId:'u',user:{id:'u',name:'User'}},body},res={statusCode:200,status(code){this.statusCode=code;return this;},json(value){this.body=value;calls.push(['json',value]);return this;}};return {req,res,run:()=>route.handlers.at(-1)(req,res)};}
 return {work,calls,routes,deps,authorize,limited,get database(){return database;},set database(value){database=value;},invoke};
}

test('installed legacy import retains historical tombstones but rejects malformed deleted identities before publication',async()=>{
 const loaded=applyAction(initialState(),{id:'original-source',userId:'u',type:'load',payload:{genome:'custom',chrom:'archive',start:0,sequence:'ACGT'.repeat(12),tracks:[],source:'SIMULATED'}}),annotated=applyAction(loaded,{id:'historical-note',userId:'u',type:'annotation',payload:{start:30,end:40,label:'Original target'}}),deleted=applyAction(annotated,{userId:'u',type:'removeAnnotation',payload:{id:'historical-note'}}),cut=applyAction(deleted,{id:'cut',userId:'u',type:'edit',payload:{start:0,end:42,sequence:''}});
 assert.ok(cut.deletedAnnotations[0].anchor.sourceAnchor.end>cut.sequence.length);
 assert.equal(cut.deletedAnnotations[0].author,'u','Fixture actor matches the real authenticated event contract');
 const wire=JSON.parse(JSON.stringify({state:cut})); // Express receives parsed HTTP JSON, not JS undefined fields.
 const f=fixture(),valid=f.invoke('post','/api/workspaces/import',wire);await valid.run();assert.equal(valid.res.statusCode,201);assert.deepEqual(valid.res.body.state.deletedAnnotations,cut.deletedAnnotations);assert.throws(()=>applyAction(valid.res.body.state,{type:'restoreAnnotation',payload:{id:'historical-note'}}),/explicit new anchor/);
 for(const mutate of [note=>note.id='',note=>note.anchor.segments[0].offset=-1]){const state=JSON.parse(JSON.stringify(deleted));mutate(state.deletedAnnotations[0]);const g=fixture(),invalid=g.invoke('post','/api/workspaces/import',{state});await assert.rejects(invalid.run(),/deleted annotation/);assert.equal(g.calls.some(call=>call[0]==='new'||call[0]==='save'),false);}
 const nonJSON=structuredClone(cut);nonJSON.deletedAnnotations[0].author=undefined;const strict=fixture(),invalid=strict.invoke('post','/api/workspaces/import',{state:nonJSON});await assert.rejects(invalid.run(),/non-JSON/);assert.equal(strict.calls.some(call=>call[0]==='new'||call[0]==='save'),false);
});

test('collection/import installers retain invitation read route and auth/join limiter identities',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>r.method+' '+r.path),['get /api/workspaces','post /api/workspaces','get /api/workspaces/:id','get /api/workspaces/:id/event','get /api/workspaces/:id/invite','post /api/workspaces/:id/invite','post /api/join','post /api/workspaces/:id/import-tracks','post /api/workspaces/import','post /api/workspaces/:id/copy']);for(const r of f.routes)assert.equal(r.handlers[0],f.authorize);assert.equal(f.routes.find(route=>route.path==='/api/join').handlers[1],f.limited);assert.deepEqual(f.calls,[]);
});

test('actual list/join routes read live replacement database and preserve membership filtering, sort and public users',async()=>{
 const f=fixture();f.database={users:{u:{id:'u',name:'Updated'},v:{id:'v',name:'Other'}},workspaces:{newer:{id:'newer',members:['u'],updatedAt:8},older:{id:'older',members:['u'],updatedAt:2},hidden:{id:'hidden',members:['v'],updatedAt:99,invite:'token',inviteRole:'viewer',roles:{v:'owner'}}}};const list=f.invoke('get','/api/workspaces');await list.run();assert.deepEqual(list.res.body.map(w=>w.id),['newer','older']);const join=f.invoke('post','/api/join',{invite:'token'});await join.run();assert.equal(f.database.workspaces.hidden.roles.u,'viewer');assert.deepEqual(f.calls.filter(c=>['save','broadcast','json'].includes(c[0])).slice(-3).map(c=>c[0]),['save','broadcast','json']);assert.deepEqual(f.calls.find(c=>c[0]==='broadcast')[2].members,[{id:'v',name:'Other'},{id:'u',name:'Updated'}]);const before=f.database.workspaces.hidden.members.length;await join.run();assert.equal(f.database.workspaces.hidden.members.length,before);
});

test('actual create waits for save, trims name and invite rejects non-owner before any mutation',async()=>{
 let release;const f=fixture({save:()=>new Promise(resolve=>release=resolve)}),h=f.invoke('post','/api/workspaces',{name:'  Named  '}),pending=h.run();assert.equal(h.res.body,undefined);assert.equal(f.calls[0][1].state.name,'Named');release();await pending;assert.equal(h.res.statusCode,201);const denied=f.invoke('post','/api/workspaces/:id/invite',{role:'viewer'});denied.req.auth.userId='v';await denied.run();assert.equal(denied.res.statusCode,403);assert.equal(f.work.invite,undefined);
 const owner=fixture(),invite=owner.invoke('post','/api/workspaces/:id/invite',{role:'viewer'});await invite.run();assert.match(invite.res.body.invite,/^[0-9a-f]{48}$/);assert.equal(owner.work.inviteRole,'viewer');assert.deepEqual(owner.calls.map(c=>c[0]),['save','json']);const bad=owner.invoke('post','/api/join',{invite:'not-valid'});await bad.run();assert.equal(bad.res.statusCode,404);
});

test('concurrent invitation mutation is rejected before changing token and failed save restores prior role',async()=>{
 let reject;const f=fixture({save:()=>new Promise((_,no)=>{reject=no;})});f.work.invite='saved-token';f.work.inviteRole='viewer';
 const first=f.invoke('post','/api/workspaces/:id/invite',{role:'editor'}),pending=first.run(),issued=f.work.invite;
 const second=f.invoke('post','/api/workspaces/:id/invite',{role:'viewer'});await second.run();assert.equal(second.res.statusCode,409);assert.equal(f.work.invite,issued);assert.equal(first.res.body,undefined);
 reject(Error('failed save'));await assert.rejects(pending,/failed save/);assert.equal(f.work.invite,'saved-token');assert.equal(f.work.inviteRole,'viewer');
 const retry=f.invoke('post','/api/workspaces/:id/invite',{role:'viewer'}),again=retry.run();assert.equal(retry.res.body,undefined,'lock released for explicit retry');reject(Error('second failed save'));await assert.rejects(again,/second failed/);assert.equal(f.work.invite,'saved-token');
});
test('actual copy retains parent revision but resets named versions/history and awaits durable response',async()=>{
 const f=fixture();f.work.state.name='Source';f.work.state.versionBookmarks=[{id:'b'}];f.work.revision=9;const h=f.invoke('post','/api/workspaces/:id/copy');await h.run();assert.equal(h.res.statusCode,201);assert.deepEqual(h.res.body.parentProject,{id:'A',revision:9});assert.deepEqual(h.res.body.state.versionBookmarks,[]);assert.deepEqual(h.res.body.events,[]);assert.equal(h.res.body.revision,0);assert.equal(h.res.body.state.name,'Source · my copy');assert.equal(f.work.state.versionBookmarks.length,1);assert.deepEqual(f.calls.map(c=>c[0]),['new','save','json']);
});

test('actual track import preserves context service arguments and rejects changed canonical object/head after await',async()=>{
 {let release,received;const f=fixture({prepareImportedTracks:input=>{received=input;return new Promise(resolve=>release=resolve);}}),h=f.invoke('post','/api/workspaces/:id/import-tracks',{revision:0}),run=h.run();assert.equal(received.workspace,f.work);assert.equal(received.readContigs,f.deps.chromosomes);assert.match(received.datasetId,/^[0-9a-f-]{36}$/);f.work.revision=1;release({tracks:[]});await run;assert.equal(h.res.statusCode,409);assert.equal(f.work.events.length,0);}
 {let current,release;const f=fixture({workspace:()=>current,prepareImportedTracks:()=>new Promise(resolve=>release=resolve)});current=f.work;const h=f.invoke('post','/api/workspaces/:id/import-tracks',{revision:0}),run=h.run();current={...current};release({tracks:[]});await assert.rejects(run,/Workspace changed while validating import/);assert.equal(f.calls.some(c=>c[0]==='save'),false);}
});

test('actual track import derives batch inverse and persists before broadcast/ACK',async()=>{
 const f=fixture({prepareImportedTracks:async()=>({tracks:[{id:'imported',source:'BED import',importDataset:{id:'dataset'},features:[]}]})}),h=f.invoke('post','/api/workspaces/:id/import-tracks',{revision:0});await h.run();assert.equal(f.work.events[0].type,'batch');assert.ok(f.work.events[0].inverse);assert.equal(f.work.revision,1);assert.deepEqual(f.calls.map(c=>c[0]),['save','broadcast','json']);
});

test('actual archive import rederives inverses, validates history/integrity and keeps provider jobs inert',async()=>{
 const f=fixture(),initial=initialState(),event={id:'rename',type:'rename',payload:{name:'Imported'},userId:'u',time:1,revision:1,inverse:{type:'forged'}},state=applyAction(initial,event),source={id:'source',owner:'u',members:['u'],initial,state,events:[event],revision:1,proteinSearchJobs:[{id:'never-restart',status:'running'}]},bundle=await createProjectArchive(source),h=f.invoke('post','/api/workspaces/import',bundle);await h.run();assert.equal(h.res.statusCode,201);assert.equal(h.res.body.events[0].inverse.type,'rename');assert.equal(h.res.body.events[0].inverse.payload.name,initial.name);assert.equal(h.res.body.proteinSearchJobs,undefined);assert.ok(h.res.body.archivedSnapshots);assert.deepEqual(f.calls.map(c=>c[0]),['new','save','json']);
 const altered=structuredClone(bundle);altered.integrity.digest='0'.repeat(64);await assert.rejects(f.invoke('post','/api/workspaces/import',altered).run(),/checksum/);const inconsistent={format:'biolens-project',workspace:{...source,state:{...state,name:'Wrong'}}};await assert.rejects(f.invoke('post','/api/workspaces/import',inconsistent).run(),/history does not match/);
});

test('index retains collection/import positions, live database getter and canonical constructors/DTO/broadcast',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),auth=source.indexOf('installAuthRoutes(app,'),collection=source.indexOf('installWorkspaceCollectionRoutes(app,'),broadcast=source.indexOf('function broadcast('),mutation=source.indexOf('installWorkspaceMutationRoutes(app,'),imports=source.indexOf('installWorkspaceImportRoutes(app,'),research=source.indexOf('installWorkspaceResearchRoutes(app,');assert.ok(auth<collection&&collection<broadcast&&broadcast<mutation&&mutation<imports&&imports<research);assert.match(source.slice(collection,broadcast),/getDatabase:\(\)=>db/);assert.match(source,/function newWorkspace\(/);assert.match(source,/function summary\(/);assert.match(source,/function data\(/);assert.doesNotMatch(source,/app\.(get|post)\("\/api\/(workspaces|join)/);
});

test('create copy and project-import successful DTOs retain detached own prefix across held save',async()=>{
 for(const mode of ['create','copy','import']){let release,started;const gate=new Promise(resolve=>release=resolve),saved=new Promise(resolve=>started=resolve),f=fixture({save:()=>{started();return gate;}});let h;if(mode==='create')h=f.invoke('post','/api/workspaces',{name:'Owned name'});else if(mode==='copy')h=f.invoke('post','/api/workspaces/:id/copy');else{const state=initialState(),bundle=await createProjectArchive({id:'source',owner:'u',members:['u'],initial:state,state,events:[],revision:0});h=f.invoke('post','/api/workspaces/import',bundle);}const pending=h.run();await saved;const created=f.calls.find(call=>call[0]==='new')[1],name=created.state.name;created.state.name='Future uncommitted name';created.events.push({id:'future'});created.revision=1;assert.equal(h.res.body,undefined);release();await pending;assert.equal(h.res.body.revision,0);assert.equal(h.res.body.events.length,0);assert.equal(h.res.body.state.name,name);}
});

test('join membership packet and invite scalar retain their own saved intent rather than later mutable values',async()=>{
 let release;const join=fixture({save:()=>new Promise(resolve=>release=resolve)});join.work.invite='token';join.work.inviteRole='editor';const h=join.invoke('post','/api/join',{invite:'token'});h.req.auth={userId:'v',user:join.database.users.v};const pending=h.run();join.database.users.v.name='Future name';join.work.roles.v='viewer';join.work.members.push('future');release();await pending;assert.deepEqual(h.res.body.members,['u','v']);assert.equal(h.res.body.roles.v,'editor');assert.deepEqual(join.calls.find(call=>call[0]==='broadcast')[2].members,[{id:'u',name:'User'},{id:'v',name:'Viewer'}]);const invite=fixture({save:()=>new Promise(resolve=>release=resolve)}),request=invite.invoke('post','/api/workspaces/:id/invite',{role:'viewer'}),saving=request.run();assert.equal(invite.work.invite,undefined,'new token is not live while saving');release();await saving;assert.equal(request.res.body.invite,invite.work.invite);assert.equal(request.res.body.role,'viewer');assert.match(request.res.body.invite,/^[a-f0-9]{48}$/);
});
