import {normalizeEvidence} from '../shared/evidence.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {installWorkspaceMutationRoutes,installWorkspaceConflictRoutes} from '../server/workspace-mutation-routes.js';
import {initialState,applyAction,inverseAction,replay} from '../shared/model.js';
import {workspaceJSONShape,ACTION_ACK_SHAPE_HEADER} from '../server/workspace-json-publication.js';

function fixture(overrides={}){
 const initial=applyAction(initialState(),{type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT'}}),w={id:'A',initial,state:structuredClone(initial),events:[],revision:0,conflicts:[]},calls=[],routes=[];
 const authorize=()=>{},deps={authorize,workspace:req=>{calls.push(['workspace',req.params.id]);return w;},save:async scope=>calls.push(['save',scope]),data:value=>({id:value.id,state:value.state,revision:value.revision}),broadcast:(...args)=>calls.push(['broadcast',...args]),catalog:async()=>[],trackData:async()=>({}),chromosomes:async()=>[{name:'chr1',size:1000}],region:async input=>({genome:input.genome,chrom:input.chrom,start:input.start,end:input.end,sequence:'TT',tracks:[],source:'UCSC'}),demonstration:async()=>({genome:'custom',chrom:'demo',start:0,sequence:'GG',source:'Synthetic example',sourceManifest:{trusted:true}}),...overrides};
 const app={post:(path,...handlers)=>routes.push({path,handlers})};installWorkspaceMutationRoutes(app,deps);installWorkspaceConflictRoutes(app,deps);
 function invoke(path,body={}){const route=routes.find(r=>r.path.endsWith(path));assert.ok(route,path);const req={params:{id:'A',conflictId:'c'},auth:{userId:'u',user:{id:'u',name:'User',color:'#abc'}},body},res={statusCode:200,status(value){this.statusCode=value;return this;},json(value){this.body=value;calls.push(['json',value]);return this;}};return {req,res,run:()=>route.handlers.at(-1)(req,res)};}
 function append(payload){const event={id:'prior',type:'edit',payload,userId:'u',userName:'User',time:1,revision:w.revision+1};event.inverse=inverseAction(w.state,event);w.state=applyAction(w.state,event);w.events.push(event);w.revision++;return event;}
 return {w,calls,routes,deps,authorize,invoke,append};
}
const request=(patch={})=>({revision:0,type:'edit',payload:{start:1,end:2,sequence:'T'},id:'op',...patch});

for(const actionType of ['edit','view','selection','annotation','overlay','freeformAnnotation','removeFreeformAnnotation','removeAnnotation','updateAnnotation','restoreAnnotation'])test('actual opted-in native '+actionType+' ACK and idempotent retry retain the original response and exact serialized header',async()=>{const f=fixture();if(actionType==='updateAnnotation'||actionType==='restoreAnnotation')f.w.state=applyAction(f.w.state,{id:'existing-target',type:'annotation',userId:'u',payload:{start:0,end:1,label:'Original'}});if(actionType==='restoreAnnotation')f.w.state=applyAction(f.w.state,{type:'removeAnnotation',payload:{id:'existing-target'}});for(const attempt of [0,1]){const h=f.invoke('/events',request({id:'view',type:actionType,payload:actionType==='edit'?{start:0,end:1,sequence:'T'}:actionType==='view'?{sceneLevel:'genome'}:actionType==='annotation'?{start:0,end:1,label:'original'}:actionType==='freeformAnnotation'?{anchor:{genome:'custom',chrom:'local',sceneLevel:'chromosome',center:1,span:12},points:[[0,0],[1,1]],color:'#123456'}:actionType==='updateAnnotation'?{id:'existing-target',label:'Updated'}:actionType==='restoreAnnotation'?{id:'existing-target'}:actionType==='removeFreeformAnnotation'||actionType==='removeAnnotation'?{id:'absent'}:actionType==='overlay'?{key:'genes',enabled:false}:{start:0,end:1,name:'original'},compact:true})),headers=new Map();h.req.headers={'x-biolens-owned-action':actionType+'-v1'};Object.assign(h.res,{app:{get:()=>undefined},set(key,value){headers.set(key.toLowerCase(),value);return this;},get:key=>headers.get(key.toLowerCase()),type(){return this;},send(body){this.body=body;return this;}});await h.run();const body=JSON.parse(h.res.body);assert.equal(body.event.id,'view');assert.equal(body.event.type,actionType);if(actionType==='edit'){assert.equal(body.workspace.revision,1);assert.equal(body.workspace.state.sequence,'TCGT');}else{assert.equal(body.revision,1);assert.equal(body.workspace,undefined);}assert.deepEqual(JSON.parse(headers.get(ACTION_ACK_SHAPE_HEADER.toLowerCase())),workspaceJSONShape(h.res.body));assert.equal(f.w.events.length,1);}assert.equal(f.calls.filter(call=>call[0]==='save').length,2);assert.equal(f.calls.filter(call=>call[0]==='broadcast').length,1);});

test('installed event route maps an ordinary deleted interval before original-target restoration',async()=>{
 const f=fixture();let serial=0;
 const issue=async(type,payload)=>{const h=f.invoke('/events',request({revision:f.w.revision,id:`tombstone-${serial++}`,type,payload}));await h.run();assert.equal(h.res.statusCode,200);return f.w.events.at(-1);};
 const creation=await issue('annotation',{start:1,end:3,label:'Original deleted interval',strand:'-',color:'#123456'}),id=creation.id,original=structuredClone(f.w.state.annotations[0]);
 await issue('removeAnnotation',{id});await issue('edit',{start:0,end:0,sequence:'AA'});await issue('restoreAnnotation',{id});
 const restored=f.w.state.annotations[0];assert.deepEqual([restored.start,restored.end],[3,5]);assert.deepEqual(restored.anchor.segments.map(segment=>[segment.id,segment.offset,segment.length]),original.anchor.segments.map(segment=>[segment.id,segment.offset,segment.length]));assert.deepEqual(restored.anchor.sourceAnchor,original.anchor);assert.equal(restored.color,original.color);assert.equal(f.w.state.sequence,'AAACGT');assert.deepEqual(replay(f.w.initial,f.w.events),f.w.state);
});

test('installed mutation routes retain exact order and canonical authorization middleware',()=>{
 const f=fixture();assert.deepEqual(f.routes.map(r=>r.path),['/api/workspaces/:id/events','/api/workspaces/:id/undo','/api/workspaces/:id/conflicts/:conflictId/resolve']);for(const r of f.routes)assert.equal(r.handlers[0],f.authorize);assert.deepEqual(f.calls,[]);
});

test('actual event handler rejects non-client authority/revision/id without persistence or mutation',async()=>{
 for(const patch of [{type:'training'},{revision:1},{revision:-1},{id:null},{id:'x'.repeat(81)}]){const f=fixture(),h=f.invoke('/events',request(patch));await h.run();assert.equal(h.res.statusCode,400);assert.equal(f.w.revision,0);assert.equal(f.calls.some(c=>c[0]==='save'||c[0]==='broadcast'),false);}
});

test('actual idempotent compact retry waits for durable save before acknowledging existing event',async()=>{
 let release;const f=fixture({save:()=>new Promise(resolve=>release=resolve)}),event=f.append({start:1,end:2,sequence:'T'}),h=f.invoke('/events',request({id:'prior',compact:true})),pending=h.run();assert.equal(h.res.body,undefined);release();await pending;assert.deepEqual(h.res.body,{event,revision:1});assert.equal(f.w.events.length,1);assert.equal(f.calls.some(c=>c[0]==='broadcast'),false);
 const failed=fixture({save:async()=>{throw Error('disk failed');}});failed.append({start:1,end:2,sequence:'T'});const retry=failed.invoke('/events',request({id:'prior'}));await assert.rejects(retry.run(),/disk failed/);assert.equal(retry.res.body,undefined);
});

test('actual edit handler derives inverse, persists before broadcast and emits original compact/full shapes',async()=>{
 for(const compact of [true,false]){const f=fixture(),h=f.invoke('/events',request({compact}));await h.run();assert.equal(f.w.state.sequence,'ATGT');assert.equal(f.w.revision,1);assert.ok(f.w.events[0].inverse);assert.deepEqual(f.calls.filter(c=>['save','broadcast','json'].includes(c[0])).map(c=>c[0]),['save','broadcast','json']);assert.deepEqual(h.res.body.event,f.w.events[0]);assert.notEqual(h.res.body.event,f.w.events[0],'ACK event must be detached across save');if(compact)assert.deepEqual(Object.keys(h.res.body).sort(),['event','revision']);else assert.equal(h.res.body.workspace.id,'A');}
});

test('actual stale edit rebases disjoint changes and persists overlapping conflict without broadcasting a replacement',async()=>{
 const f=fixture();f.append({start:0,end:0,sequence:'AA'});const h=f.invoke('/events',request({payload:{start:2,end:3,sequence:'T'}}));await h.run();assert.equal(f.w.events[1].payload.start,4);assert.equal(f.w.events[1].payload.end,5);
 const overlap=fixture();overlap.append({start:1,end:3,sequence:'T'});const before=overlap.w.state,conflict=overlap.invoke('/events',request({payload:{start:0,end:2,sequence:'GG'}}));await conflict.run();assert.equal(conflict.res.statusCode,409);assert.equal(overlap.w.state,before);assert.equal(overlap.w.events.length,1);assert.equal(overlap.w.conflicts[0].operationId,'op');assert.equal(overlap.calls.some(c=>c[0]==='save'),true);assert.equal(overlap.calls.some(c=>c[0]==='broadcast'),false);
});

test('actual stale local annotation is rejected and server-only restoration metadata is stripped',async()=>{
 const f=fixture();f.append({start:0,end:0,sequence:'A'});const h=f.invoke('/events',request({type:'annotation',payload:{start:0,end:1,label:'late'}}));await h.run();assert.equal(h.res.statusCode,409);assert.equal(f.w.events.length,1);
 const clean=fixture(),bookmark=clean.invoke('/events',request({type:'bookmark',payload:{revision:0,label:'Version',bookmarkId:'forged',restoreAnnotations:['forged'],restoreSegments:['forged']}}));await bookmark.run();for(const key of ['bookmarkId','restoreAnnotations','restoreSegments'])assert.equal(Object.hasOwn(clean.w.events[0].payload,key),false);
});

test('actual trusted load rereads provider data and rejects changed head after either provider/demo await',async()=>{
 const f=fixture(),h=f.invoke('/events',request({type:'load',payload:{genome:'hg38',chrom:'chr1',start:0,sequence:'AA',source:'UCSC',tracks:[{id:'forged'}]}}));await h.run();assert.equal(f.w.state.sequence,'TT');assert.deepEqual(f.w.events[0].payload.tracks,[]);
 for(const demo of [false,true]){let release;const g=fixture({[demo?'demonstration':'region']:()=>new Promise(resolve=>release=resolve)}),pending=g.invoke('/events',request({type:'load',payload:demo?{demonstration:true}:{genome:'hg38',chrom:'chr1',start:0,sequence:'AA',source:'UCSC'}})),run=pending.run();g.w.revision=1;release({genome:'custom',chrom:'demo',start:0,sequence:'GG'});await run;assert.equal(pending.res.statusCode,409);assert.equal(g.w.events.length,0);}
});

test('actual undo uses canonical own inverse and preserves save/broadcast/response order',async()=>{
 const f=fixture();f.append({start:1,end:2,sequence:'T'});const h=f.invoke('/undo',{redo:false});await h.run();assert.equal(f.w.state.sequence,'ACGT');assert.equal(f.w.revision,2);assert.deepEqual(f.calls.filter(c=>['save','broadcast','json'].includes(c[0])).map(c=>c[0]),['save','broadcast','json']);const empty=fixture(),rejected=empty.invoke('/undo');await rejected.run();assert.equal(rejected.res.statusCode,409);assert.equal(empty.w.revision,0);
});

test('canonical delete undo restores resolved status while client restoreStatus cannot change ordinary Restore',async()=>{
 const f=fixture();let serial=0;
 const issue=async(type,payload)=>{const h=f.invoke('/events',request({revision:f.w.revision,id:`annotation-op-${serial++}`,type,payload}));await h.run();assert.equal(h.res.statusCode,200);return f.w.events.at(-1);};
 const created=await issue('annotation',{start:1,end:3,label:'Resolved note',color:'#123456',strand:'-'}),id=created.id;
 await issue('updateAnnotation',{id,status:'resolved',hidden:true});const original=structuredClone(f.w.state.annotations[0]),source=structuredClone(f.w.state);
 const deletion=await issue('removeAnnotation',{id,restoreStatus:'open'});assert.equal(Object.hasOwn(deletion.payload,'restoreStatus'),false);assert.deepEqual(deletion.inverse,{type:'restoreAnnotation',payload:{id,restoreStatus:'resolved'}});
 for(const redo of [false,true,false]){const h=f.invoke('/undo',{redo});await h.run();assert.equal(h.res.statusCode,200);if(redo)assert.equal(f.w.state.annotations.length,0);else assert.deepEqual(f.w.state.annotations,[original]);}
 assert.deepEqual(replay(f.w.initial,f.w.events),f.w.state);assert.equal(f.w.state.sequence,source.sequence);assert.deepEqual(f.w.state.sequenceRevision,source.sequenceRevision);
 await issue('removeAnnotation',{id});const restored=await issue('restoreAnnotation',{id,restoreStatus:'resolved'});assert.equal(Object.hasOwn(restored.payload,'restoreStatus'),false);assert.deepEqual(f.w.state.annotations,[{...original,status:'open'}]);assert.deepEqual(replay(f.w.initial,f.w.events),f.w.state);
});

test('installed undo route supplies canonical initial state for legacy resolved deletion without changing recorded inverse',async()=>{
 const f=fixture();let initial=applyAction(f.w.initial,{id:'legacy-note',userId:'u',type:'annotation',payload:{start:1,end:3,label:'Legacy resolved'}});initial=applyAction(initial,{type:'updateAnnotation',payload:{id:'legacy-note',status:'resolved'}});f.w.initial=initial;
 const event={id:'legacy-delete',type:'removeAnnotation',payload:{id:'legacy-note'},userId:'u',revision:1,inverse:{type:'restoreAnnotation',payload:{id:'legacy-note'}}};f.w.state=applyAction(initial,event);f.w.events=[event];f.w.revision=1;
 const recorded=structuredClone(event),before=structuredClone(initial),h=f.invoke('/undo');await h.run();assert.equal(h.res.statusCode,200);assert.deepEqual(f.w.events[0],recorded);assert.deepEqual(f.w.initial,before);assert.deepEqual(f.w.state.annotations,initial.annotations);assert.equal(f.w.events[1].payload.restoreStatus,'resolved');assert.deepEqual(replay(initial,f.w.events),f.w.state);
});

test('actual reviewed conflict resolution awaits durability before original edit/resolution broadcasts',async()=>{
 for(const resolution of ['keep-current','apply-reviewed']){const f=fixture();f.w.conflicts=[{id:'c',status:'open',parentRevision:0,payload:{sequence:'forged-old'}}];const h=f.invoke('/resolve',{revision:0,resolution,payload:{start:1,end:2,sequence:'G'}});await h.run();assert.equal(f.w.conflicts[0].status,'resolved');assert.equal(f.w.events.at(-1).type,'conflictResolution');assert.equal(f.w.events.length,resolution==='keep-current'?1:2);if(resolution==='apply-reviewed')assert.equal(f.w.state.sequence,'AGGT');const order=f.calls.filter(c=>['save','broadcast','json'].includes(c[0])).map(c=>c[0]);assert.deepEqual(order,resolution==='keep-current'?['save','broadcast','json']:['save','broadcast','broadcast','json']);}
 const f=fixture();f.w.conflicts=[{id:'c',status:'open'}];const stale=f.invoke('/resolve',{revision:1,resolution:'keep-current'});await stale.run();assert.equal(stale.res.statusCode,409);assert.equal(f.w.events.length,0);
});

test('index retains mutation/conflict installer positions and canonical persistence/broadcast assembly',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),presence=source.indexOf('function presence('),mutations=source.indexOf('installWorkspaceMutationRoutes(app,'),imports=source.indexOf('installWorkspaceImportRoutes(app,'),research=source.indexOf('installWorkspaceResearchRoutes(app,'),conflicts=source.indexOf('installWorkspaceConflictRoutes(app,'),organisms=source.indexOf('app.get("/api/organisms"');assert.ok(presence<mutations&&mutations<imports&&imports<research&&research<conflicts&&conflicts<organisms);assert.match(source,/function broadcast\(/);assert.match(source,/import \{ db, init, save, transactAuth,transactInvitation,transactRecoveryMetadata, indexWorkspaceHistory,getCommittedDescriptor,listCommittedDescriptors,readCommittedWorkspace \}/);for(const name of ['installWorkspaceMutationRoutes','installWorkspaceConflictRoutes'])assert.equal((source.match(new RegExp(name+'\\(app,','g'))||[]).length,1);assert.doesNotMatch(source,/app\.post\("\/api\/workspaces\/:id\/(events|undo|conflicts)/);
});

test('actual simulated LOAD admits exact canonical zero-width source boundaries without widening and keeps source/window guards',async()=>{
 const context={assembly:'custom',chrom:'points',track:'points',source:'SIMULATED',family:'interval',format:'bed',sourceVersion:'fixture-v1'},point=position=>normalizeEvidence({chrom:'points',chromStart:position,chromEnd:position,name:'Point '+position},context),payload={genome:'custom',chrom:'points',start:100,sequence:'ACGT',source:'SIMULATED',tracks:[{id:'points',kind:'custom',features:[point(100),point(102),point(104)]}]},before=structuredClone(payload),f=fixture(),h=f.invoke('/events',request({type:'load',payload}));await h.run();assert.equal(h.res.statusCode,200);assert.deepEqual(f.w.state.tracks[0].features,before.tracks[0].features);assert.ok(f.w.state.tracks[0].features.every(row=>row.start===row.end));assert.equal(f.w.state.sequence,'ACGT');assert.equal(f.w.events.length,1);
 for(const change of [row=>({...row,anchor:null}),row=>({...row,anchor:{...row.anchor,kind:'interval'}}),row=>({...row,anchor:{...row.anchor,assembly:'hg38'}}),row=>({...row,anchor:{...row.anchor,contig:'other'}}),row=>({...row,anchor:{...row.anchor,start0:101}}),row=>({...row,anchor:{...row.anchor,end0:103}}),row=>({...row,anchor:{...row.anchor,coordinateDomain:'project'}}),row=>({...row,provenance:{...row.provenance,coordinateConvention:'1-based-inclusive'}}),()=>point(99),()=>point(105),row=>({...row,start:100.5,end:100.5}),row=>({...row,start:103,end:102})]){const blocked=fixture(),invalid={...payload,tracks:[{id:'points',features:[change(point(102))]}]},attempt=blocked.invoke('/events',request({type:'load',payload:invalid}));await assert.rejects(attempt.run,/Simulated evidence is outside/);assert.equal(blocked.w.events.length,0);assert.equal(blocked.w.state.chrom,'x');assert.equal(blocked.calls.some(row=>row[0]==='save'||row[0]==='broadcast'),false);}
 const interval=fixture(),ordinary=interval.invoke('/events',request({type:'load',payload:{...payload,tracks:[{id:'ordinary',features:[{start:100,end:101}]}]}}));await ordinary.run();assert.equal(interval.w.state.tracks[0].features[0].end,101);assert.deepEqual(payload,before);
});
