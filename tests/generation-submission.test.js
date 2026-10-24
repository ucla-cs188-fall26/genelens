import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {initialState,applyAction} from '../shared/model.js';
import {dispatchComputation} from '../server/computation-policy.js';
import {canonicalInput} from '../shared/analysis-run.js';
import {readGenerationSubmission,readGenerationSubmissions,saveGenerationSubmission,prepareGenerationSubmission,executeGenerationSubmission,generationSubmissionRaw,reauthorizePreparedGeneration} from '../shared/generation-submission.js';

async function fixture(){
 const entries=new Map(),storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)};
 const state=applyAction(initialState(),{id:'source-revision',type:'load',payload:{genome:'custom',chrom:'original',start:0,sequence:'ACGT'}});
 const identity={userId:'actor',workspaceId:'workspace-generation'},input={modelId:'model',function:'original objective',maxTokens:100,temperature:0};
 const record=await prepareGenerationSubmission({...identity,input,state,authorization:{trigger:'user'}});
 const work={id:identity.workspaceId,computationRuns:[]};let providers=0,posts=0,reads=0,drop=false,neverArrives=false;
 const save=value=>saveGenerationSubmission(value,storage);await save(record);
 const request=async(url,body)=>{
  if(body===undefined){reads++;const found=work.computationRuns.find(run=>url.endsWith('/'+run.id));if(!found)throw Object.assign(Error('missing'),{status:404});return structuredClone(found);}
  posts++;if(neverArrives){neverArrives=false;throw TypeError('connection lost before server');}
  const {computation,...capturedInput}=body;
  const output=await dispatchComputation({workspace:work,userId:identity.userId,action:'generation',provider:'local-generation',input:capturedInput,authorization:computation,persist:async()=>{},execute:async()=>{providers++;return {sequence:'TTAA',executionApplication:{name:'original execution',revision:'original-server'}};}});
  if(drop){drop=false;throw TypeError('completed response lost');}return output;
 };
 return {entries,storage,identity,input,state,record,work,save,request,get providers(){return providers;},get posts(){return posts;},get reads(){return reads;},drop(){drop=true;},neverArrives(){neverArrives=true;}};
}
test('lost completed generation ACK survives serialized reload and retrieves original result without provider reexecution',async()=>{
 const f=await fixture();f.drop();await assert.rejects(executeGenerationSubmission(f.record,{request:f.request,save:f.save,allowSubmit:true}),/response lost/);
 assert.equal(f.providers,1);assert.equal(f.posts,1);assert.equal(f.work.computationRuns[0].status,'completed');
 const reloaded=readGenerationSubmission(f.identity,f.storage);assert.equal(reloaded.status,'dispatched');
 const recovered=await executeGenerationSubmission(reloaded,{request:f.request,save:f.save,allowSubmit:true});
 assert.equal(f.reads,1);assert.equal(f.posts,1);assert.equal(f.providers,1);assert.equal(recovered.result.sequence,'TTAA');
 assert.equal(recovered.result.manifest.id,f.record.manifest.id);assert.equal(recovered.result.manifest.workspaceId,f.identity.workspaceId);
 assert.deepEqual(recovered.result.manifest.inputs,f.input);assert.deepEqual(recovered.result.manifest.source,f.record.manifest.source);
 assert.equal(recovered.result.manifest.application.revision,'original-server');assert.equal(readGenerationSubmission(f.identity,f.storage).status,'acknowledged');
});
test('reload reconciliation never submits; explicit original404 retry reuses exact id and input safely',async()=>{
 const f=await fixture();f.neverArrives();await assert.rejects(executeGenerationSubmission(f.record,{request:f.request,save:f.save,allowSubmit:true}),/before server/);
 const reloaded=readGenerationSubmission(f.identity,f.storage);await assert.rejects(executeGenerationSubmission(reloaded,{request:f.request,save:f.save}),error=>error.status===404);
 assert.equal(f.posts,1);assert.equal(f.providers,0);
 await executeGenerationSubmission(reloaded,{request:f.request,save:f.save,allowSubmit:true});assert.equal(f.providers,1);assert.equal(f.posts,2);
 assert.equal(f.work.computationRuns.length,1);assert.equal(f.work.computationRuns[0].id,f.record.manifest.id);
});
test('unknown/reserved or mismatched original ledger never allows a new dispatch',async()=>{
 for(const status of ['reserved','running','unknown']){
  const f=await fixture(),record={...f.record,status:'dispatched'};await f.save(record);
  const remote={id:record.manifest.id,workspaceId:record.workspaceId,userId:record.userId,action:'generation',provider:'local-generation',input:record.input,status};
  let calls=0;await assert.rejects(executeGenerationSubmission(record,{request:async(url,body)=>{assert.equal(body,undefined);calls++;return remote;},save:f.save,allowSubmit:true}),/identity is retained/);assert.equal(calls,1);assert.equal(readGenerationSubmission(f.identity,f.storage).status,'dispatched');
  await assert.rejects(executeGenerationSubmission(record,{request:async()=>({...remote,userId:'other'}),save:f.save,allowSubmit:true}),/identity does not match/);
 }
});
test('local persistence failure and retired context block provider dispatch and preserve raw recovery',async()=>{
 const f=await fixture();let calls=0;
 await assert.rejects(executeGenerationSubmission(f.record,{request:async()=>calls++,save:()=>{throw Error('storage denied');},allowSubmit:true}),/storage denied/);assert.equal(calls,0);
 await assert.rejects(executeGenerationSubmission(f.record,{request:async()=>calls++,save:f.save,allowSubmit:true,isCurrent:()=>false}),/context changed/);assert.equal(calls,0);
 const [key]=f.entries.keys();f.entries.set(key,'raw unsupported recovery');assert.throws(()=>readGenerationSubmission(f.identity,f.storage));assert.equal(generationSubmissionRaw(f.identity,f.storage),'raw unsupported recovery');await assert.rejects(f.save(f.record));assert.equal(f.entries.get(key),'raw unsupported recovery');
});
test('different-input preparations coexist and original completion updates only its own identity',async()=>{
 const f=await fixture();const acknowledged=await executeGenerationSubmission(f.record,{request:f.request,save:f.save,allowSubmit:true});
 const next=await prepareGenerationSubmission({...f.identity,input:{...f.input,function:'new intent'},state:f.state,authorization:{trigger:'policy',policyId:'original-policy'}});await f.save(next);
 assert.notEqual(next.manifest.id,f.record.manifest.id);assert.equal(next.authorization.policyId,'original-policy');
 await f.save(acknowledged.record);assert.equal(readGenerationSubmission(f.identity,f.storage).manifest.id,next.manifest.id);
 const other=await prepareGenerationSubmission({...f.identity,input:f.input,state:f.state,authorization:{trigger:'user'}});await f.save(other);assert.equal(readGenerationSubmissions(f.identity,f.storage).length,3);
 assert.equal(readGenerationSubmission({...f.identity,userId:'other'},f.storage),null);
});
test('failed ledger outcome is reconciled as failed, never presented as successful completion',async()=>{
 const f=await fixture(),record={...f.record,status:'dispatched'};await f.save(record);
 const remote={id:record.manifest.id,workspaceId:record.workspaceId,userId:record.userId,action:'generation',provider:'local-generation',input:record.input,status:'failed',error:'worker failed',updatedAt:1};
 const outcome=await executeGenerationSubmission(record,{request:async()=>remote,save:f.save});assert.equal(outcome.result.manifest.status,'failed');assert.equal(outcome.record.status,'acknowledged');assert.equal(outcome.result.error,'worker failed');
});
test('missing or malformed original request identity is retained but cannot dispatch a generated replacement',async()=>{
 const f=await fixture(),bad=structuredClone(f.record);delete bad.manifest.id;delete bad.authorization.requestId;
 const [key]=f.entries.keys();f.entries.set(key,JSON.stringify(bad));assert.throws(()=>readGenerationSubmission(f.identity,f.storage),/Unrecognized/);
 let calls=0;await assert.rejects(executeGenerationSubmission(bad,{request:async()=>calls++,save:f.save,allowSubmit:true}),/Unrecognized/);assert.equal(calls,0);
});
test('TrainingPanel uses actor-scoped durable generation handoff and preserves newer presentation intent',async()=>{
 const source=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8'),drawer=await readFile(new URL('../src/ScientificToolDrawer.jsx',import.meta.url),'utf8');
 assert.match(drawer,/<TrainingPanel userId=\{annotationUserId\}/);
 assert.match(source,/executeGenerationSubmission\(record,\{request:api\}\)/,'mount reconciliation has no allowSubmit');
 assert.match(source,/intent===generationIntent.current/);assert.match(source,/isCurrent:\(\)=>owns\(\)&&canSubmit\(\)/);
 assert.match(source,/generationSubmissionRaw/);assert.match(source,/Export original generation recovery/);
 assert.doesNotMatch(source,/computation:\{\.\.\.generationAuthorization,requestId:manifest.id\}/);
});

test('actual TrainingPanel late manual inspection cannot replace a newer acknowledged generation with unchanged inputs',async()=>{
 const source=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8');
 const nodes=[];function walk(node){if(!node||typeof node!=='object')return;if(node.type)nodes.push(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);}
 walk(createRequire(import.meta.url)('@babel/parser').parse(source,{sourceType:'module',plugins:['jsx']}));
 const inspection=source.match(/\{generationRecovery&&<button disabled=\{mutationBlocked\|\|busy\} onClick=\{async\(\)=>\{\r?\n([\s\S]*?)\r?\n        \}\}>Inspect original generation status/);
 const generationNode=nodes.find(node=>node.type==='FunctionDeclaration'&&node.id?.name==='generate'),generation=generationNode?[null,source.slice(generationNode.body.start+1,generationNode.body.end-1)]:null;
 assert.ok(inspection&&generation,'extract actual production callback bodies, not duplicate their guards');
 const f=await fixture(),old={...f.record,status:'acknowledged'},next={...f.record,manifest:{...f.record.manifest,id:'next-generation-id'},authorization:{trigger:'user',requestId:'next-generation-id'},status:'prepared'};
 let resolveOld;const pending=new Promise(resolve=>resolveOld=resolve),results=[];
 const context={key:'same-context',input:canonicalInput(f.input),allowed:true};
 // This extracted reconciliation case starts with an already committed numeric
 // input. Actual owned draft blocking/commit is mounted in its own cohort.
 const environment={temperatureDraft:{canRun:()=>true},generationContext:{current:context},generationIntent:{current:1},generationFlight:{current:null},generationRecovery:old,
  executeGenerationSubmission:async record=>record.manifest.id===old.manifest.id?pending:{record:{...next,status:'acknowledged'},result:{sequence:'NEW',manifest:next.manifest}},
  api(){assert.fail('callbacks must use execution adapter');},setGenerationRecovery:record=>{environment.generationRecovery=record;},setResult:result=>results.push(result),setGenerationMessage(){},setGenerationLedgerInspection(){},
  mutationBlocked:false,pretrainedBusy:false,busy:false,capturePermission:()=>()=>true,generationKey:context.key,generationInput:f.input,canonicalInput,setBusy(){},async refreshGenerationJobs(){},
  readGenerationSubmission:()=>old,readGenerationSubmissions:()=>[old],setGenerationInventory(){},userId:f.identity.userId,work:{id:f.identity.workspaceId,state:f.state},prepareGenerationSubmission:async()=>next,generationAuthorization:{trigger:'user'},saveGenerationSubmission(){},onError:message=>assert.fail(message)};
 const dispatchOwner={},store=createWorkspaceFieldStore({requireActor:true});store.activateActor('SIMULATED-extracted-generation-owner');
 Object.assign(environment,{workspaceFieldStore:store,dispatchOwner,committedDispatch:{current:dispatchOwner},actorEpoch:store.actorVersion(),committedTask:{current:'generate'},models:[]});
 const selected={id:f.input.modelId,status:'complete'};Object.assign(environment,{models:[selected],modelId:selected.id,selectedModelChoices:[{record:selected}]});
 const selection=nodes.find(node=>node.type==='VariableDeclarator'&&node.id?.name==='generationSelection');assert.ok(selection?.init?.arguments?.[0]);environment.generationSelection=Function('environment',`with(environment){return (${source.slice(selection.init.arguments[0].start,selection.init.arguments[0].end)})();}`)(environment);environment.committedGenerationSelection={current:environment.generationSelection};
 for(const name of ['ownsDispatch','ownsTask','ownsGenerationSelection']){const declaration=nodes.find(node=>node.type==='VariableDeclarator'&&node.id?.name===name);assert.ok(declaration,'actual '+name+' guard');environment[name]=Function('environment',`with(environment){return (${source.slice(declaration.init.start,declaration.init.end)});}`)(environment);}
 const activeDeclaration=nodes.find(node=>node.type==='VariableDeclaration'&&node.declarations.some(item=>item.id.name==='activeModels'));assert.ok(activeDeclaration);Object.assign(environment,Function('environment',`with(environment){${source.slice(activeDeclaration.start,activeDeclaration.end)}return {active};}`)(environment));
 const compile=body=>Function('environment',`with(environment){return async function(){${body}\n};}`)(environment);
 const inspect=compile(inspection[1]),generate=compile(generation[1]);
 const inspecting=inspect();await generate();assert.equal(results.length,1);assert.equal(results[0].sequence,'NEW');
 resolveOld({record:old,result:{sequence:'OLD',manifest:old.manifest}});await inspecting;
 assert.equal(environment.generationContext.current,context,'no owner/input change is needed to expose the race');
 assert.equal(results.length,1);assert.equal(results[0].manifest.id,next.manifest.id);
 const choose=source.match(/onClick=\{\(\)=>\{([^\n]*?)\}\}>Choose original request/);assert.ok(choose);
 environment.generationRecovery=old;environment.record=next;
 const inspectingAgain=inspect();await compile(choose[1])();await inspectingAgain;
 assert.equal(environment.generationRecovery,next,'deliberate latest inventory choice wins over late inspection');assert.equal(results.length,1);
});

test('concurrent unrelated preparations preserve both identities and same-input pending request remains exact',async()=>{
 const f=await fixture(),b=await prepareGenerationSubmission({...f.identity,input:{...f.input,function:'B'},state:f.state,authorization:{trigger:'user'}}),c=await prepareGenerationSubmission({...f.identity,input:{...f.input,function:'C'},state:f.state,authorization:{trigger:'user'}});
 await Promise.all([f.save(b),f.save(c)]);assert.deepEqual(readGenerationSubmissions(f.identity,f.storage).map(item=>item.manifest.id),[f.record.manifest.id,b.manifest.id,c.manifest.id]);
 assert.equal(readGenerationSubmission(f.identity,f.storage,canonicalInput(f.input)).manifest.id,f.record.manifest.id);
 const duplicate=await prepareGenerationSubmission({...f.identity,input:f.input,state:f.state,authorization:{trigger:'user'}});await assert.rejects(f.save(duplicate),/unresolved original identity/);
});
test('legacy singleton migration retains exact raw text and original request while appending another input',async()=>{
 const f=await fixture(),[key]=f.entries.keys(),raw=JSON.stringify(f.record,null,2);f.entries.set(key,raw);
 const next=await prepareGenerationSubmission({...f.identity,input:{...f.input,function:'different'},state:f.state,authorization:{trigger:'user'}});await f.save(next);
 const migrated=JSON.parse(f.entries.get(key));assert.equal(migrated.schema,2);assert.equal(migrated.legacyRaw,raw);assert.deepEqual(migrated.records[0],f.record);assert.equal(migrated.records[1].manifest.id,next.manifest.id);
});
test('inventory count and byte caps refuse additions without evicting original unresolved identities',async()=>{
 const f=await fixture();for(let i=1;i<32;i++)await f.save(await prepareGenerationSubmission({...f.identity,input:{...f.input,function:'request '+i},state:f.state,authorization:{trigger:'user'}}));
 const raw=generationSubmissionRaw(f.identity,f.storage),overflow=await prepareGenerationSubmission({...f.identity,input:{...f.input,function:'overflow'},state:f.state,authorization:{trigger:'user'}});
 await assert.rejects(f.save(overflow),/32-request/);assert.equal(generationSubmissionRaw(f.identity,f.storage),raw);
 const g=await fixture(),huge=await prepareGenerationSubmission({...g.identity,input:{...g.input,function:'large metadata'},state:g.state,authorization:{trigger:'user'}});huge.manifest={...huge.manifest,limitations:['x'.repeat(1_048_576)]};
 const original=generationSubmissionRaw(g.identity,g.storage);await assert.rejects(g.save(huge),/1 MB/);assert.equal(generationSubmissionRaw(g.identity,g.storage),original);
});
test('prepared reauthorization requires original404, exact CAS and preserves original ID against stale authorization dispatch',async()=>{
 const f=await fixture(),notFound=async()=>{throw Object.assign(Error('missing'),{status:404});};
 const updated=await reauthorizePreparedGeneration(f.record,{trigger:'policy',policyId:'reviewed-policy'},{request:notFound,storage:f.storage});
 assert.equal(updated.manifest.id,f.record.manifest.id);assert.deepEqual(updated.input,f.record.input);assert.equal(updated.authorization.policyId,'reviewed-policy');
 let posts=0;await assert.rejects(executeGenerationSubmission(f.record,{request:async()=>posts++,save:f.save,allowSubmit:true}),/stale update/);assert.equal(posts,0);
 await assert.rejects(reauthorizePreparedGeneration(updated,{trigger:'user'},{request:async()=>({id:updated.manifest.id}),storage:f.storage}),/already has a server identity/);
 await assert.rejects(reauthorizePreparedGeneration(updated,{trigger:'user'},{request:notFound,storage:f.storage,isCurrent:()=>false}),/context changed/);
});
test('dispatch winning a prepared reauthorization race blocks policy replacement and retains original immutable authorization',async()=>{
 const f=await fixture();let release;const pending=new Promise((resolve,reject)=>release=()=>reject(Object.assign(Error('missing'),{status:404})));
 const changing=reauthorizePreparedGeneration(f.record,{trigger:'policy',policyId:'late-policy'},{request:()=>pending,storage:f.storage});
 await f.save({...f.record,status:'dispatched'});release();await assert.rejects(changing,/changed during review/);
 const current=readGenerationSubmission(f.identity,f.storage);assert.equal(current.status,'dispatched');assert.equal(current.authorization.trigger,'user');
 await assert.rejects(reauthorizePreparedGeneration(current,{trigger:'user'},{request:async()=>assert.fail('no GET for dispatched identity'),storage:f.storage}),/cannot be reauthorized/);
});

test('actual prepared reauthorization control rejects another editor input before GET/save and allows restored original input',async()=>{
 const source=await readFile(new URL('../src/TrainingPanel.jsx',import.meta.url),'utf8');
 const control=source.match(/<button disabled=\{(mutationBlocked\|\|busy\|\|canonicalInput\(generationRecovery.input\)!==canonicalInput\(generationInput\))\} onClick=\{async\(\)=>\{\r?\n([\s\S]*?)\r?\n        \}\}>Reauthorize prepared generation with current policy/);
 assert.ok(control,'test extracts exact production disabled expression and callback');
 const f=await fixture(),context={allowed:true,input:canonicalInput({...f.input,function:'different editor objective'})};let reads=0,reauthorizations=0;const messages=[];
 const environment={generationRecovery:f.record,generationInput:{...f.input,function:'different editor objective'},generationAuthorization:{trigger:'policy',policyId:'editor-policy'},mutationBlocked:false,busy:false,
  generationFlight:{current:null},generationContext:{current:context},generationIntent:{current:1},canonicalInput,setGenerationMessage:message=>messages.push(message),setBusy(){},setGenerationRecovery(){},setGenerationInventory(){},
  userId:f.identity.userId,work:{id:f.identity.workspaceId},readGenerationSubmissions:()=>[f.record],api:async()=>{reads++;throw Object.assign(Error('missing'),{status:404});},
  reauthorizePreparedGeneration:async(record,authorization,options)=>{reauthorizations++;return reauthorizePreparedGeneration(record,authorization,{...options,storage:f.storage});}};
 const disabled=()=>Function('environment',`with(environment){return ${control[1]};}`)(environment);
 const invoke=Function('environment',`with(environment){return async function(){${control[2]}\n};}`)(environment);
 assert.equal(disabled(),true);await invoke();assert.equal(reads,0);assert.equal(reauthorizations,0);assert.match(messages.at(-1),/Restore original generation inputs/);
 environment.generationInput=f.input;context.input=canonicalInput(f.input);assert.equal(disabled(),false);await invoke();
 assert.equal(reads,1);assert.equal(reauthorizations,1);assert.equal(readGenerationSubmission(f.identity,f.storage).authorization.policyId,'editor-policy');
});
