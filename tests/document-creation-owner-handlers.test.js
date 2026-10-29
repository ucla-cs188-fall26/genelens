import {mountOrdinarySurfaceFixture} from './helpers/ordinary-surface-fixture.js';
import {workspacePanelSurface} from '../shared/workspace-command-surfaces.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {createSavedRegionCopyOriginal} from '../src/saved-region-copy-original.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function extract(start,end){const at=source.indexOf(start),stop=source.indexOf(end,at);assert.ok(at>=0,start);assert.ok(stop>at,end);return source.slice(at,stop);}
const creationSource=await readFile(new URL('../src/workspace-creation.js',import.meta.url),'utf8');
const scienceSource=await readFile(new URL('../src/workspace-science.js',import.meta.url),'utf8');
const listSource=await readFile(new URL('../src/workspace-list-controller.js',import.meta.url),'utf8');
const bodies=listSource.slice(listSource.indexOf('  async function fetchWorkspaceList('),listSource.indexOf('  return {fetchWorkspaceList,'))+extract('  function pauseReadRetryRecovery(','  const {retireAuthWorkspace,')+scienceSource.slice(scienceSource.indexOf('  async function applySequenceProposal('),scienceSource.indexOf('  function scientificToolError('))+creationSource.slice(creationSource.indexOf('  function beginDocumentSubmission('),creationSource.indexOf('  return {beginDocumentSubmission,'))+scienceSource.slice(scienceSource.indexOf('  function scientificToolError('),scienceSource.indexOf('  async function focusAnalysisResult('));
function fixture(){
 const calls=[],requests=[],db=new Map(),session=createModalSession(modalOwnerKey('u','A'));let serial=0;
 const make=(id,sequence='ACGT')=>({id,owner:'u',revision:1,events:[],state:applyAction(initialState(),{id:'load-'+id,type:'load',payload:{genome:'custom',chrom:id,start:0,sequence,source:'SIMULATED'}})});db.set('A',make('A'));db.set('B',make('B','GGGG'));
 const env={publicationOwner:undefined,readSavedWorkspace:undefined,work:db.get('A'),workRef:{current:db.get('A')},user:{id:'u'},statusIdentity:{current:{userId:'u'}},historyIndex:null,readOnlyProject:false,draftPending:false,actionStatus:{getSnapshot:()=>({pending:0})},loadGeneration:{current:4},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},modal:'new',newName:'Captured name',newSequencePreview:{records:[{id:'one',sequence:'ACGT'},{id:'two',sequence:'TTAA'}],fasta:true},applyAction,initialState,proposalApplicability:()=>({applicable:true})};
 const clone=value=>structuredClone(value);
 env.workspaceListRequest={current:null};
 env.documentSubmissionRef={current:null};env.setDocumentSubmission=value=>{env.documentSubmission=value;};
 env.api=async(url,payload)=>{
  const actor=env.statusIdentity.current.userId;requests.push({url,payload:clone(payload),actor});await env.gate?.(url,payload);
  if(env.errorAt?.(url,payload))throw Error('phase failed');
  if(url==='/workspaces'&&!payload)return [...db.values()].filter(w=>w.owner===actor).map(w=>({id:w.id,name:w.state.name}));
  if(url==='/workspaces'||url==='/workspaces/import'){
   const id='created-'+(++serial),w={id,owner:actor,revision:0,events:[],state:{...initialState(),name:payload?.name||'Imported'}};db.set(id,w);return clone(w);
  }
  const match=url.match(/^\/workspaces\/([^/]+)(?:\/(events|copy|import-tracks))?$/);assert.ok(match,url);const w=db.get(match[1]);assert.ok(w,url);
  if(match[2]==='copy'){const copy={...clone(w),id:'created-'+(++serial),owner:actor};db.set(copy.id,copy);return clone(copy);}
  if(match[2]==='events'){
   assert.equal(payload.revision,w.revision,'Each explicit phase must address its created revision');const event={...clone(payload),revision:w.revision+1,userId:actor};w.state=applyAction(w.state,event);w.events.push(event);w.revision++;return env.compact?.(url,payload)?{revision:w.revision,event}: {workspace:clone(w)};
  }
  if(match[2]==='import-tracks'){w.revision++;w.state={...w.state,imported:true};return {workspace:clone(w)};}
  return clone(w);
 };
 env.setModal=value=>{session.intent();env.modal=typeof value==='function'?value(env.modal):value;calls.push(['modal',env.modal]);};env.captureModalSession=()=>session.capture();env.isCurrentModalSession=token=>session.isCurrent(token);
 env.accept=w=>{calls.push(['accept',w.id]);if(env.workRef.current.id!==w.id){env.loadGeneration.current++;session.observeOwner(modalOwnerKey(env.user.id,w.id));}env.work=env.workRef.current=w;};
 for(const name of ['setHistoryIndex','setPlaying','setActiveAnalysis','setNotice','setWorkspaces','activatePanel','finishNavigation','fail'])env[name]=(...args)=>calls.push([name,...args]);
 env.verifyProjectArchive=async archive=>{calls.push(['verify',clone(archive)]);await env.verifyGate?.();};env.editDNA=async()=>{};
 env.readNewSequencePreview=()=>env.newSequencePreview;const handlers=Function('env',`with(env){${bodies};return {newDocument,importData,copyDocument,copySavedAnnotationRegion,publishSimulation,openSequenceProposal,applySequenceProposal,captureDocumentIntent,documentInputIntent};}`)(env);
 function hold(predicate){let release,held=false;const gate=new Promise(resolve=>{release=resolve;});env.gate=(...args)=>{if(!held&&predicate(...args)){held=true;return gate;}};return {release,ready:()=>held};}
 function chooseB(){env.loadGeneration.current++;env.work=env.workRef.current=db.get('B');session.observeOwner(modalOwnerKey('u','B'));}
 return {env,calls,requests,db,handlers,hold,chooseB};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function retainedCopyFixture(){
 const f=fixture(),values=new Map(),store=createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)})});store.activateActor('u');
 f.env.savedRegionOriginal=createSavedRegionCopyOriginal({store,actor:'u',workspaceId:'A',storage:()=>({getItem:key=>values.get(key)??null})});
 const region={genome:'custom',chrom:'retained',start:20,sequence:'TTAA',sequenceRevision:{id:'saved-revision'},annotations:[]};f.env.workRef.current.state.annotationLibrary=[region];
 const args={index:0,region,scope:{isOwnerCurrent:()=>true,isCurrent:(index,value)=>index===0&&value===region}},api=f.env.api;let lose=true,prepared;
 f.env.api=async(url,payload)=>{
  if(!url.endsWith('/copy'))return api(url,payload);
  f.requests.push({url,payload:structuredClone(payload)});
  if(!prepared){prepared=structuredClone(f.db.get('A'));prepared.id='retained-copy';prepared.state.sequence=region.sequence;prepared.savedAnnotationRegionCopy={schema:'biolens-saved-annotation-region-copy/1',actor:'u',sourceWorkspaceId:'A',operationId:payload.operationId,sourceRevision:payload.savedAnnotationRegion.revision,index:0,sequenceRevisionId:'saved-revision'};f.db.set(prepared.id,prepared);}
  if(lose){lose=false;throw Error('reply lost');}return structuredClone(prepared);
 };
 return {...f,args,store};
}
test('actual saved-region creation retains lost reply original and explicit recovery repeats its exact body',async()=>{
 const f=retainedCopyFixture();await f.handlers.copySavedAnnotationRegion(f.args);
 assert.equal(f.env.savedRegionOriginal.inspect().status,'retained');assert.equal(f.calls.some(row=>row[0]==='accept'),false);
 await f.handlers.copySavedAnnotationRegion(f.args);assert.equal(f.requests.filter(row=>row.url.endsWith('/copy')).length,1,'fresh duplicate refused');
 f.env.workRef.current.revision++;f.env.workRef.current.state.annotationLibrary=[];
 await f.handlers.copySavedAnnotationRegion({scope:f.args.scope,recover:true});const copies=f.requests.filter(row=>row.url.endsWith('/copy'));
 assert.equal(copies.length,2);assert.deepEqual(copies[1].payload,copies[0].payload);assert.equal(f.env.savedRegionOriginal.inspect().status,'empty');assert.equal(f.env.workRef.current.id,'retained-copy');assert.equal(f.db.get('A').state.sequence,'ACGT');
});
test('actual saved-region original storage refusal prevents API dispatch',async()=>{
 const f=retainedCopyFixture(),store=createWorkspaceFieldStore({requireActor:true,storage:()=>({getItem:()=>null,setItem(){throw Error('storage denied');}})});store.activateActor('u');
 f.env.savedRegionOriginal=createSavedRegionCopyOriginal({store,actor:'u',workspaceId:'A',storage:()=>({getItem:()=>null})});await f.handlers.copySavedAnnotationRegion(f.args);
 assert.equal(f.requests.filter(row=>row.url.endsWith('/copy')).length,0);assert.equal(f.calls.some(row=>row[0]==='accept'),false);
});
for(const kind of ['head','occurrence','state'])test('actual saved-region '+kind+' replacement during persistence refuses dispatch',async()=>{
 const f=retainedCopyFixture(),entry=f.store.acquire('A','saved-annotation-region-copy','input',null);
 f.store.subscribe(entry,()=>{const work=f.env.workRef.current;if(kind==='head')work.revision++;if(kind==='occurrence')work.state.annotationLibrary=[structuredClone(f.args.region)];if(kind==='state')work.state=structuredClone(work.state);});
 await f.handlers.copySavedAnnotationRegion(f.args);assert.equal(f.requests.filter(row=>row.url.endsWith('/copy')).length,0);assert.equal(f.calls.some(row=>row[0]==='accept'),false);
 assert.equal(f.env.savedRegionOriginal.inspect().status,'retained');
});
test('actual bulk New document retains captured inputs and all completed records without replacing newer B',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces');const p=f.handlers.newDocument();await tick();assert.equal(gate.ready(),true);f.env.newSequencePreview.records[0].sequence='CCCC';f.chooseB();f.env.setModal('annotations');gate.release();await p;
 const created=[...f.db.values()].filter(w=>w.id.startsWith('created-'));assert.deepEqual(created.map(w=>[w.state.name,w.state.sequence]),[['one','ACGT'],['two','TTAA']]);assert.equal(f.calls.some(x=>x[0]==='accept'),false);assert.equal(f.env.modal,'annotations');assert.equal(f.env.workRef.current.id,'B');assert.deepEqual(f.calls.find(x=>x[0]==='setWorkspaces')[1].filter(w=>w.id.startsWith('created-')).map(w=>w.id),created.map(w=>w.id));
 assert.ok(f.requests.filter(r=>r.payload?.type==='load'||r.payload?.type==='view').every(r=>r.url.includes('/created-')));assert.equal(f.db.get('A').state.sequence,'ACGT');
});
test('actual owned New document focuses only final complete record and preserves explicit load/view history',async()=>{
 const f=fixture();await f.handlers.newDocument();assert.deepEqual(f.calls.filter(x=>x[0]==='accept'),[['accept','created-2']]);assert.equal(f.env.modal,null);assert.equal(f.env.workRef.current.state.sequence,'TTAA');assert.deepEqual(f.db.get('created-1').events.map(e=>e.type),['load','view']);assert.equal(f.db.get('A').state.sequence,'ACGT');
});
test('actual bulk creation stops NEW dispatch under changed actor without deleting an issued copy',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces');const p=f.handlers.newDocument();await tick();f.env.statusIdentity.current.userId='new';gate.release();await p;assert.equal(f.requests.length,1);assert.equal(f.db.size,3);assert.equal(f.db.get('created-1').owner,'u');assert.equal(f.calls.some(x=>x[0]==='accept'||x[0]==='fail'),false);
});
test('actual project import retains verification input/checksum path while modal or destination changes',async()=>{
 const f=fixture();let release;f.env.verifyGate=()=>new Promise(resolve=>{release=resolve;});const project={name:'Archive',checksums:{sha256:'fixture'},workspace:{label:'original'}};const p=f.handlers.importData({format:'project',preview:{project}});await tick();project.workspace.label='edited';f.chooseB();f.env.setModal('features');release();await p;assert.equal(f.calls.find(x=>x[0]==='verify')[1].workspace.label,'original');assert.equal(f.requests.find(r=>r.url==='/workspaces/import').payload.workspace.label,'original');assert.equal(f.env.modal,'features');assert.equal(f.calls.some(x=>x[0]==='accept'),false);assert.equal(f.db.size,3);
 const changed=fixture();let finishVerification;changed.env.verifyGate=()=>new Promise(resolve=>{finishVerification=resolve;});const pending=changed.handlers.importData({format:'project',preview:{project}});await tick();changed.env.statusIdentity.current.userId='new';finishVerification();await pending;assert.equal(changed.requests.length,0,'No import request under a changed account after verification');
});
test('actual FASTA import finishes all explicit records in background and retains source provenance',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces');const p=f.handlers.importData({format:'fasta',name:'FASTA',preview:{sequences:[{id:'f1',sequence:'AC'},{id:'f2',sequence:'GT'}]}});await tick();f.chooseB();gate.release();await p;assert.deepEqual([...f.db.values()].filter(w=>w.id.startsWith('created-')).map(w=>[w.state.chrom,w.state.sequence,w.state.source]),[['f1','AC','FASTA import'],['f2','GT','FASTA import']]);assert.equal(f.calls.some(x=>x[0]==='accept'),false);
});
test('actual track import keeps original context revision and reconciles only same-owner document, not newer modal',async()=>{
 for(const change of ['workspace','modal']){const f=fixture(),gate=f.hold(url=>url.endsWith('/import-tracks')),context={workspaceId:'A',revision:1,checksum:'original'};const p=f.handlers.importData({format:'bed',text:'chrA\t0\t1',name:'Intervals',context,preview:{}});await tick();if(change==='workspace')f.chooseB();else f.env.setModal('features');gate.release();await p;const request=f.requests.find(r=>r.url.endsWith('/import-tracks'));assert.deepEqual(request.payload.context,context);assert.equal(f.calls.some(x=>x[0]==='accept'),change==='modal');assert.notEqual(f.env.modal,null);}
});
test('actual candidate copy rejects ABA focus ownership and preserves captured source manifest/sequence',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),manifest={id:'run-original',workspaceId:'A'};const p=f.handlers.openSequenceProposal('TTAA','Candidate',manifest);await tick();manifest.id='changed';f.chooseB();f.env.work=f.env.workRef.current=f.db.get('A');f.env.loadGeneration.current++;f.env.setModal('annotations');gate.release();await p;
 const candidate=f.db.get('created-1');assert.equal(candidate.state.sequence,'TTAA');const analysis=candidate.events.find(e=>e.type==='analysis').payload;assert.equal(analysis.manifest.id,'run-original');assert.equal(analysis.input.runId,'run-original');assert.equal(f.calls.some(x=>x[0]==='accept'),false);assert.equal(f.env.modal,'annotations');
 const fallback=fixture();fallback.env.compact=(_,payload)=>payload?.type==='analysis';const late=fallback.hold(url=>url==='/workspaces/created-1'),pending=fallback.handlers.openSequenceProposal('TTAA','Candidate',{id:'r',workspaceId:'A'});await tick();assert.equal(late.ready(),true);fallback.env.statusIdentity.current.userId='new';late.release();await pending;assert.equal(fallback.calls.some(x=>x[0]==='accept'),false,'Fallback GET cannot focus another account');
 const current=fixture();await current.handlers.openSequenceProposal('TTAA','Candidate',{id:'r',workspaceId:'A'});assert.deepEqual(current.calls.filter(x=>x[0]==='accept'),[['accept','created-1']]);assert.ok(current.calls.some(x=>x[0]==='activatePanel'&&x[1]==='explore'));assert.equal(current.db.get('A').state.sequence,'ACGT');
});
test('actual copy and simulation complete captured original records without late destination takeover',async()=>{
 for(const type of ['copy','simulation']){const f=fixture(),gate=f.hold(url=>type==='copy'?url.endsWith('/copy'):url==='/workspaces'),payload={name:'Simulation',genome:'custom',chrom:'simulated',start:0,sequence:'TTTT',source:'SIMULATED',focus:{start0:0,end0:4}};const p=type==='copy'?f.handlers.copyDocument():f.handlers.publishSimulation(payload);await tick();payload.sequence='CCCC';f.chooseB();gate.release();await p;assert.equal(f.env.workRef.current.id,'B');assert.equal(f.db.get('created-1').state.sequence,type==='copy'?'ACGT':'TTTT');assert.equal(f.calls.some(x=>x[0]==='accept'),false);assert.ok(f.calls.some(x=>x[0]==='setWorkspaces'));}
});
test('actual partial bulk failure keeps completed and issued documents visible without guessed success focus',async()=>{
 const f=fixture();f.env.errorAt=(url,payload)=>url==='/workspaces/created-2/events'&&payload.type==='load';await f.handlers.newDocument();assert.equal(f.db.get('created-1').state.sequence,'ACGT');assert.ok(f.db.has('created-2'));assert.equal(f.calls.some(x=>x[0]==='accept'),false);assert.ok(f.calls.some(x=>x[0]==='fail'));assert.equal(f.calls.find(x=>x[0]==='setWorkspaces')[1].length,4);
});
test('actual creation retires only current owned preview through existing rollback before generation advance',()=>{
 const f=fixture();f.env.navigationPreviewRef.current={workspaceId:'A',generation:4};f.handlers.captureDocumentIntent();assert.deepEqual(f.calls.find(x=>x[0]==='finishNavigation'),['finishNavigation',4,true]);assert.equal(f.env.loadGeneration.current,5);
 const accepted=fixture();accepted.env.workRef.current.state.browseLocation={genome:'hg38',chrom:'chr2',start:0,end:10};accepted.handlers.captureDocumentIntent();assert.equal(accepted.calls.some(x=>x[0]==='finishNavigation'),false,'Accepted reference browse is not rolled back');
});
test('actual proposal apply success notice cannot overwrite a newer document intent',async()=>{
 const f=fixture();let release;f.env.editDNA=()=>new Promise(resolve=>{release=resolve;});const p=f.handlers.applySequenceProposal({workspaceId:'A',canApply:true,source:{},original:'ACGT',candidate:'TCGT',difference:{start:0,end:1,inserted:'T'}});await tick();f.chooseB();release();await p;assert.equal(f.calls.some(x=>x[0]==='setNotice'),false);
});

test('same-presentation synchronous creation claim blocks doubled New and Copy without superseding the first bulk',async()=>{
 for(const kind of ['newDocument','copyDocument']){const f=fixture(),gate=f.hold(url=>url==='/workspaces'||url.endsWith('/copy'));const first=f.handlers[kind]();await tick();const generation=f.env.loadGeneration.current;await f.handlers[kind]();assert.equal(f.env.loadGeneration.current,generation);assert.equal(f.requests.filter(r=>r.url==='/workspaces'&&r.payload||r.url.endsWith('/copy')).length,1);gate.release();await first;assert.equal(f.env.documentSubmissionRef.current,null);assert.equal(f.env.workRef.current.id,kind==='newDocument'?'created-2':'created-1');}
});

test('pending field edit keeps claim blocked but excludes old bulk success from closing or focusing newer input',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),first=f.handlers.newDocument();await tick();f.handlers.documentInputIntent();f.env.newName='Newer name';f.env.newSequencePreview={records:[{id:'newer',sequence:'GGGG'}],fasta:false};await f.handlers.copyDocument();assert.equal(f.requests.length,1);assert.ok(f.calls.some(x=>x[0]==='setNotice'&&/already in progress/.test(x[1])));gate.release();await first;assert.equal(f.env.modal,'new');assert.equal(f.env.newName,'Newer name');assert.equal(f.env.workRef.current.id,'A');assert.deepEqual([...f.db.values()].filter(w=>w.id.startsWith('created-')).map(w=>w.state.sequence),['ACGT','TTAA']);assert.equal(f.env.documentSubmissionRef.current,null);
});

test('explicit new modal allows independent claim and old finally cannot unlock it',async()=>{
 const f=fixture();let releaseOld,releaseNew;const oldGate=new Promise(resolve=>{releaseOld=resolve;}),newGate=new Promise(resolve=>{releaseNew=resolve;});let issued=0;f.env.gate=(url,payload)=>{if(url==='/workspaces'&&payload){const index=++issued;if(index===1)return oldGate;if(index===2)return newGate;}};
 const old=f.handlers.newDocument();await tick();f.env.setModal(null);f.env.setModal('new');f.env.newSequencePreview={records:[{id:'later',sequence:'GGGG'}],fasta:false};const later=f.handlers.newDocument();await tick();const claim=f.env.documentSubmissionRef.current;assert.equal(issued,2);releaseOld();await old;assert.equal(f.env.documentSubmissionRef.current,claim);assert.equal(issued,3);await f.handlers.newDocument();assert.equal(issued,3);releaseNew();await later;assert.equal(f.env.documentSubmissionRef.current,null);assert.equal(f.env.workRef.current.state.sequence,'GGGG');assert.equal([...f.db.values()].filter(w=>w.id.startsWith('created-')).length,3);
});

test('actual import same-turn claim runs one captured bulk and release after partial failure permits deliberate retry',async()=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),input={format:'fasta',text:'>one\nACGT',name:'Input',preview:{sequences:[{id:'one',sequence:'ACGT'},{id:'two',sequence:'TTAA'}]}};const first=f.handlers.importData(input);await tick();await f.handlers.importData(input);assert.equal(f.requests.length,1);gate.release();await first;assert.equal([...f.db.values()].filter(w=>w.id.startsWith('created-')).length,2);
 const failed=fixture();failed.env.errorAt=(url,payload)=>payload?.type==='load';await failed.handlers.newDocument();assert.equal(failed.env.documentSubmissionRef.current,null);failed.env.errorAt=null;await failed.handlers.copyDocument();assert.equal(failed.env.workRef.current.id,'created-2');
});

test('explicit panel intent invalidates pending creation presentation before invoking existing panel/view handlers',async t=>{
 const f=fixture(),gate=f.hold(url=>url==='/workspaces'),pending=f.handlers.newDocument();await tick();
 const start=source.indexOf('  function activatePanel('),end=source.indexOf('  function readSketchSubmissionEvidence(',start);assert.ok(start>=0&&end>start);assert.match(source.slice(start,end),/^  function activatePanel\([\s\S]*\n  }\s*$/);const effects=[];Object.assign(f.env,{retireScientificDestination:()=>effects.push(['retire-focus']),setPanel:id=>effects.push(['panel',id]),setMenuOpen:value=>effects.push(['menu',value]),setContextMenu:value=>effects.push(['context',value]),setDockOpen:value=>effects.push(['dock',value]),action:async(...args)=>effects.push(['action',...args])});
 f.env.ordinarySurfaces=await mountOrdinarySurfaceFixture(t);f.env.workspacePanelSurface=workspacePanelSurface;
 const activate=Function('env',`with(env){${source.slice(start,end)};return activatePanel;}`)(f.env);activate('edit');await tick();assert.equal(f.env.isCurrentModalSession(f.env.documentSubmissionRef.current.session),false);assert.deepEqual(effects,[['retire-focus'],['panel','edit'],['menu',false],['context',null],['dock',true],['action','view',{panel:'edit'},true]]);gate.release();await pending;assert.equal(f.env.workRef.current.id,'A');assert.equal(f.env.modal,'new');
});

