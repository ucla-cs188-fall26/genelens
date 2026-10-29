import test from 'node:test';
import {EventEmitter} from 'node:events';
import {installWorkspaceImportRoutes} from '../server/workspace-document-routes.js';
import {installWorkspaceMutationRoutes} from '../server/workspace-mutation-routes.js';
import {serializedWorkspaceResponse} from './helpers/serialized-workspace-response.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
const source=await readFile(new URL('../src/workspace-creation.js',import.meta.url),'utf8');
const isolated=source.replace("import {api} from './api.js';",'').replace("import {verifyProjectArchive} from '../shared/project-archive.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  function beginDocumentSubmission(','  const {api,verifyProjectArchive}=environment;\n  function beginDocumentSubmission(');
const {createWorkspaceCreation,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){const session=createModalSession(modalOwnerKey('u','A')),calls=[],requests=[],db=new Map();let serial=0,gate=null,preview={records:[{id:'one',sequence:'ACGT'}],fasta:false},reads=0;
 const make=(id,owner='u')=>({id,owner,revision:0,state:initialState(),initial:initialState(),events:[]}),original=make('A');original.state=applyAction(original.state,{id:'seed',type:'load',payload:{genome:'custom',chrom:'A',start:0,sequence:'AAAA',tracks:[]}});db.set('A',original);
 const input={work:original,user:{id:'u'},historyIndex:null,newName:'Captured name',readNewSequencePreview:()=>{reads++;return preview;},documentSubmissionRef:{current:null},statusIdentity:{current:{workspaceId:'A',userId:'u'}},workRef:{current:original},loadGeneration:{current:4},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},isCurrentModalSession:token=>session.isCurrent(token),captureModalSession:()=>session.capture(),finishNavigation:(...args)=>calls.push(['finishNavigation',...args]),fetchWorkspaceList:async actor=>{calls.push(['list',actor]);return [...db.values()];},fail:message=>calls.push(['error',message])};
 for(const name of ['setDocumentSubmission','setNotice','setHistoryIndex','setPlaying','setActiveAnalysis','activatePanel'])input[name]=value=>calls.push([name,value]);input.setModal=value=>{session.intent();calls.push(['modal',value]);};input.accept=work=>{calls.push(['accept',work.id]);if(work.id!==input.workRef.current.id){input.loadGeneration.current++;session.observeOwner(modalOwnerKey(input.statusIdentity.current.userId,work.id));}input.workRef.current=work;input.work=work;input.statusIdentity.current.workspaceId=work.id;};
 const environment={verifyProjectArchive:async archive=>calls.push(['verify',structuredClone(archive)]),api:async(url,payload)=>{const actor=input.statusIdentity.current.userId;requests.push({url,payload:structuredClone(payload),actor});if(gate)await gate(url,payload);if(url==='/workspaces'||url==='/workspaces/import'||url.endsWith('/copy')){const work=make('created-'+(++serial),actor);if(url==='/workspaces'){work.state={...work.state,name:payload.name};work.initial=structuredClone(work.state);}if(url.endsWith('/copy'))work.state=structuredClone(input.workRef.current.state);db.set(work.id,work);return structuredClone(work);}const match=url.match(/^\/workspaces\/([^/]+)(\/events)?$/);assert.ok(match,url);const work=db.get(match[1]);if(match[2]){const event={...payload,userId:actor,revision:work.revision+1};work.state=applyAction(work.state,event);work.events.push(event);work.revision++;return {workspace:structuredClone(work),event};}return structuredClone(work);}};setup(environment);
 return {input,calls,requests,db,session,get reads(){return reads;},get preview(){return preview;},set preview(value){preview=value;},create:patch=>createWorkspaceCreation({...input,...patch}),hold(predicate){const pending=deferred();let used=false;gate=(...args)=>{if(!used&&predicate(...args)){used=true;return pending.promise;}};return pending;}};
}

test('real creator factory is inert and lazy preview reader resolves only inside original handler try',async()=>{
 const f=fixture(),first=f.create(),second=f.create();assert.notEqual(first.newDocument,second.newDocument);assert.equal(f.reads,0);assert.equal(f.requests.length,0);assert.equal(f.input.documentSubmissionRef.current,null);await first.newDocument();assert.equal(f.reads,1);assert.equal(f.input.workRef.current.state.name,'Captured name');assert.equal(f.input.workRef.current.state.sequence,'ACGT');assert.equal(f.input.documentSubmissionRef.current,null);const broken=fixture();await broken.create({readNewSequencePreview:()=>{throw Error('preview unavailable');}}).newDocument();assert.deepEqual(broken.calls,[['error','preview unavailable']]);assert.equal(broken.requests.length,0);
});

test('real workflows share one synchronous claim across new-document/copy/import/simulation/proposal render closures',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),pending=f.create().newDocument();const claim=f.input.documentSubmissionRef.current;assert.ok(claim);await f.create().copyDocument();await f.create().importData({format:'fasta',preview:{sequences:[{id:'x',sequence:'TT'}]}});await f.create().publishSimulation({name:'sim',sequence:'ACGT'});await f.create().openSequenceProposal('ACGT','Candidate',{});assert.equal(f.requests.length,1);assert.equal(f.input.documentSubmissionRef.current,claim);gate.resolve();await pending;assert.equal(f.input.documentSubmissionRef.current,null);assert.equal(f.db.size,2);
});

test('real creator snapshots source payload and old modal completion retains durable records without focusing or clearing new input',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),pending=f.create().newDocument();f.preview.records[0].sequence='CCCC';f.create().documentInputIntent();f.input.newName='New name';f.preview={records:[{id:'later',sequence:'GGGG'}],fasta:false};gate.resolve();await pending;assert.equal(f.input.workRef.current.id,'A');assert.equal(f.db.get('created-1').state.sequence,'ACGT');assert.equal(f.input.newName,'New name');assert.equal(f.calls.some(c=>c[0]==='accept'),false);assert.ok(f.calls.some(c=>c[0]==='list'&&c[1]==='u'));assert.equal(f.input.documentSubmissionRef.current,null);
});

test('real actor switch preserves issued creation but prevents subsequent event dispatch under new credentials',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),pending=f.create().newDocument();f.input.statusIdentity.current.userId='other';gate.resolve();await pending;assert.equal(f.requests.length,1);assert.equal(f.db.get('created-1').owner,'u');assert.equal(f.db.get('created-1').events.length,0);assert.equal(f.calls.some(c=>c[0]==='accept'||c[0]==='error'),false);assert.equal(f.input.documentSubmissionRef.current,null);
});

test('real claim release uses pointer equality and cannot clear newer independently owned submission',()=>{
 const f=fixture(),commands=f.create(),old=commands.beginDocumentSubmission('Old');f.session.intent();const newer=f.create().beginDocumentSubmission('New');assert.notEqual(old.submission,newer.submission);commands.releaseDocumentSubmission(old);assert.equal(f.input.documentSubmissionRef.current,newer.submission);commands.releaseDocumentSubmission(newer);assert.equal(f.input.documentSubmissionRef.current,null);
});

test('real producer workflows retain simulation/proposal/FASTA/archive contracts through canonical prepare and finish',async()=>{
 for(const kind of ['simulation','proposal','fasta','archive']){const f=fixture(),commands=f.create();if(kind==='simulation')await commands.publishSimulation({name:'Simulation',genome:'custom',chrom:'sim',start:0,sequence:'ACGT',focus:{start0:0,end0:4}});if(kind==='proposal')await commands.openSequenceProposal('TTAA','Proposal',{id:'run',workspaceId:'A'});if(kind==='fasta')await commands.importData({format:'fasta',preview:{sequences:[{id:'one',sequence:'AC'},{id:'two',sequence:'GT'}]}});if(kind==='archive')await commands.importData({format:'project',preview:{project:{archive:'reviewed'}}});assert.equal(f.input.documentSubmissionRef.current,null);assert.ok(f.calls.some(c=>c[0]==='accept'));if(kind==='proposal'){const work=f.input.workRef.current;assert.deepEqual(work.events.map(e=>e.type),['load','analysis']);assert.equal(work.state.sequence,'TTAA');assert.equal(work.state.analyses.at(-1).kind,'sequence-proposal');}if(kind==='fasta'){assert.equal(f.db.size,3);assert.equal(f.input.workRef.current.state.sequence,'GT');}if(kind==='archive')assert.deepEqual(f.calls.find(c=>c[0]==='verify')[1],{archive:'reviewed'});}
});

test('App creator factory preserves canonical claim/ref and lazy preview initialization without moving hook or sibling controllers',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),factory=app.indexOf('=createWorkspaceCreation('),preview=app.indexOf('const newSequencePreview=useMemo(');assert.ok(factory>=0&&factory<preview);assert.match(app,/readNewSequencePreview:\(\)=>newSequencePreview,documentSubmissionRef,statusIdentity,workRef/);assert.match(app,/documentSubmissionRef=useRef\(null\)/);assert.match(source,/async function newDocument\(\) \{\s*let intent;\s*try \{\s*const newSequencePreview=readNewSequencePreview\(\);/);assert.doesNotMatch(source,/useState|useRef|useEffect|useMemo|createModalSession/);const science=await readFile(new URL('../src/workspace-science.js',import.meta.url),'utf8');assert.ok(science.includes('  function scientificToolError('));assert.ok(science.includes('  async function applySequenceProposal('));assert.doesNotMatch(app,/function (beginDocumentSubmission|captureDocumentIntent|prepareCreatedDocument|newDocument|importData|copyDocument|publishSimulation|openSequenceProposal)\(/);
});

for(const mode of ['current','proposal','simulation','dismiss','focus','actor','logout','same-actor-session'])test('actual native sequence birth '+mode+' preserves durable workflow and separates source intent',async()=>{
 const f=fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},originalFetch=globalThis.fetch,controller=createWorkspacePublicationController({authRef,statusRef:f.input.statusIdentity,workRef:f.input.workRef,loadRef:f.input.loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()});controller.bindGovernor(governor);
 const state=initialState(),saved={id:'native-created',owner:'u',members:['u'],roles:{u:'owner'},initial:state,state:structuredClone(state),revision:0,events:[],unknown:{hash:'ORIGINAL_NATIVE'}};f.db.set(saved.id,saved);
 let headersSeen,releaseHeaders,releaseEvent,born;const nativeRequests=[],routes=[],seen=new Promise(resolve=>headersSeen=resolve),hold=new Promise(resolve=>releaseHeaders=resolve),eventHold=new Promise(resolve=>releaseEvent=resolve);
 installWorkspaceMutationRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>saved,data:w=>w,save:async()=>{},broadcast(){}});
 const publicationOwner={releaseDocumentResponse:value=>{const before=governor.diagnostics().used.retainedBytes;controller.releaseDocumentResponse(value);assert.ok(governor.diagnostics().used.retainedBytes<before,'completed replacement releases only the previous no-longer-consumed native body');},captureDocumentFunding:()=>controller.captureDocumentFunding(),discardReads:scope=>controller.discardReads(scope),readDocumentAction:(...args)=>controller.readDocumentAction(...args),readDocumentBirth:async(...args)=>{born=await controller.readDocumentBirth(...args);return born;}};
 try{
  globalThis.fetch=async(url,options)=>{
   nativeRequests.push({url,body:JSON.parse(options.body)});
   if(url==='/api/workspaces'){assert.equal(options.headers['X-BioLens-Owned-Source'],'birth-v1');headersSeen();await hold;const text=JSON.stringify(saved);return new Response(text,{status:201,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});}
   assert.equal(url,'/api/workspaces/native-created/events');assert.equal(options.headers['X-BioLens-Owned-Source'],'document-v1');if(nativeRequests.length===2)await eventHold;
   const req={params:{id:saved.id},auth:{userId:'u',user:{id:'u',name:'User',color:'#123456'}},headers:{'x-biolens-owned-source':'document-v1'},body:JSON.parse(options.body)},res=serializedWorkspaceResponse(Object.assign(new EventEmitter(),{statusCode:200,status(code){this.statusCode=code;return this;}}));await routes.find(r=>r.path.endsWith('/events')).handlers.at(-1)(req,res);return new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});
  };
  const baseAccept=f.input.accept,accept=value=>{const token=controller.prepareAccept(value);assert.ok(token,'final full native child source is certified only under original live presentation');baseAccept(value);assert.equal(token.commit(),true);},commands=f.create({publicationOwner,accept}),pending=mode==='simulation'?commands.publishSimulation({name:'Simulation',genome:'custom',chrom:'native',start:0,sequence:'ACGT',source:'SIMULATED',tracks:[{id:'full-native-track',kind:'genes',features:Array.from({length:5001},(_,i)=>({id:'gene-'+i,start:0,end:4,unknown:{hash:'RAW_CHILD_'+i}}))}],focus:{start0:0,end0:4}}):mode==='proposal'?commands.openSequenceProposal('ACGT','Candidate',{id:'original-run',workspaceId:'A'}):commands.newDocument();await seen;
  if(mode==='dismiss')f.session.intent();
  if(mode==='focus'){f.input.workRef.current={id:'other'};++f.input.loadGeneration.current;}
  if(mode==='actor')f.input.statusIdentity.current.userId='other';
  if(mode==='logout')authRef.current={phase:'pending',userId:null};
  if(mode==='same-actor-session')authRef.current={phase:'verified',userId:'u'};
  controller.reconcilePendingActions();releaseHeaders();
  if(mode==='dismiss'||mode==='focus'){
   await tick();assert.ok(born,'original native response completes under original durable actor request');assert.equal(controller.hasCandidate(born),false);assert.equal(controller.prepareAccept(born),null);assert.ok(governor.diagnostics().used.retainedBytes>0,'full native body remains funded while later durable LOAD is held');assert.equal(nativeRequests.at(-1).body.type,'load');releaseEvent();
  }else releaseEvent();
  await pending;
  assert.equal(f.calls.some(row=>row[0]==='accept'),['current','proposal','simulation'].includes(mode),'only original presentation can take focus');
  assert.deepEqual(saved.events.map(e=>e.type),mode==='proposal'?['load','analysis']:['current','simulation','dismiss','focus'].includes(mode)?['load','view']:[]);
  if(saved.events.length)assert.equal(saved.state.sequence,'ACGT');if(mode==='simulation'){assert.equal(saved.state.tracks[0].features.length,5001);assert.equal(f.input.workRef.current.state.tracks[0].features[5000].unknown.hash,'RAW_CHILD_5000');assert.equal(Object.isFrozen(f.input.workRef.current.state.tracks[0].features[5000].unknown),true);}
  assert.equal(f.input.documentSubmissionRef.current,null);if(['current','proposal','simulation'].includes(mode)){assert.ok(controller.readSupport(f.input.workRef.current));assert.equal(f.requests.length,0,'all original creation phase responses use native producers');controller.retire();}assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
 }finally{releaseHeaders();releaseEvent();controller.retire();globalThis.fetch=originalFetch;}
});

for(const mode of ['current','dismiss','logout'])test('actual native viewer COPY '+mode+' retains exact latest server provenance and independent source identity',async()=>{
 const f=fixture(),source=f.input.workRef.current;source.owner='other';source.members=['other','u'];source.roles={other:'owner',u:'viewer'};source.revision=7;source.state.versionBookmarks=[{id:'original-bookmark'}];source.state.tracks=[{id:'source-track',features:Array.from({length:5001},(_,i)=>({id:'gene-'+i,unknown:{hash:'ORIGINAL_COPY_'+i}}))}];
 const policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},controller=createWorkspacePublicationController({authRef,statusRef:f.input.statusIdentity,workRef:f.input.workRef,loadRef:f.input.loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),originalFetch=globalThis.fetch,routes=[];controller.bindGovernor(governor);
 let saved=false,born,seen,release;const started=new Promise(resolve=>seen=resolve),hold=new Promise(resolve=>release=resolve);
 installWorkspaceImportRoutes({post:(path,...handlers)=>routes.push({path,handlers})},{authorize(){},workspace:()=>source,data:w=>w,save:async()=>{saved=true;},newWorkspace:(user,name)=>({id:'native-copy',owner:user.id,members:[user.id],roles:{[user.id]:'owner'},state:{...initialState(),name},events:[],revision:0})});
 const publicationOwner={captureDocumentFunding:()=>controller.captureDocumentFunding(),discardReads:scope=>controller.discardReads(scope),readDocumentCopy:async(...args)=>{born=await controller.readDocumentCopy(...args);return born;}},baseAccept=f.input.accept;
 try{
  globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/workspaces/A/copy');assert.deepEqual(JSON.parse(options.body),{});assert.equal(options.headers['X-BioLens-Owned-Source'],'copy-v1');seen();await hold;const req={params:{id:'A'},auth:{userId:'u',user:{id:'u'}},headers:{'x-biolens-owned-source':'copy-v1'},body:JSON.parse(options.body)},res=serializedWorkspaceResponse({statusCode:200,status(code){this.statusCode=code;return this;}});source.revision=9;await routes.find(r=>r.path.endsWith('/copy')).handlers.at(-1)(req,res);return new Response(res.wireBody,{status:res.statusCode,headers:Object.fromEntries(res.headers)});};
  const pending=f.create({publicationOwner,accept:value=>{const token=controller.prepareAccept(value);assert.ok(token);baseAccept(value);assert.equal(token.commit(),true);}}).copyDocument();await started;if(mode==='dismiss')f.session.intent();if(mode==='logout')authRef.current={phase:'pending',userId:null};controller.reconcilePendingActions();release();await pending;
  assert.equal(saved,true);assert.equal(f.requests.length,0);assert.equal(f.calls.some(row=>row[0]==='accept'),mode==='current');assert.equal(source.state.versionBookmarks.length,1);
  if(mode==='current'){assert.deepEqual(born.parentProject,{id:'A',revision:9});assert.equal(born.owner,'u');assert.equal(born.state.tracks[0].features.length,5001);assert.equal(born.state.tracks[0].features[5000].unknown.hash,'ORIGINAL_COPY_5000');assert.deepEqual(born.state.versionBookmarks,[]);assert.ok(controller.readSupport(born));}
  if(mode==='dismiss'){assert.ok(born);assert.equal(controller.hasCandidate(born),false);assert.equal(controller.prepareAccept(born),null);assert.equal(f.input.workRef.current,source);}
 }finally{release();controller.retire();globalThis.fetch=originalFetch;}
 assert.deepEqual(governor.diagnostics().used,{readers:0,transientBytes:0,retainedBytes:0,rowSlots:0,keySlots:0});
});
