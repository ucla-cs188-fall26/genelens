import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialState,applyAction} from '../shared/model.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function extract(start,end){const at=source.indexOf(start),stop=source.indexOf(end,at);assert.ok(at>=0,start);assert.ok(stop>at,end);return source.slice(at,stop);}
const bodies=extract('  async function fetchWorkspaceList(','  async function recordAnalysis(')+extract('  async function applySequenceProposal(','  async function placePin(')+extract('  async function importData(','  async function exportWorkspaceArchive(')+extract('  async function newDocument()','  async function signIn(');
function fixture(){
 const calls=[],requests=[],db=new Map(),session=createModalSession(modalOwnerKey('u','A'));let serial=0;
 const make=(id,sequence='ACGT')=>({id,owner:'u',revision:1,events:[],state:applyAction(initialState(),{id:'load-'+id,type:'load',payload:{genome:'custom',chrom:id,start:0,sequence,source:'SIMULATED'}})});db.set('A',make('A'));db.set('B',make('B','GGGG'));
 const env={work:db.get('A'),workRef:{current:db.get('A')},user:{id:'u'},statusIdentity:{current:{userId:'u'}},historyIndex:null,readOnlyProject:false,draftPending:false,actionStatus:{getSnapshot:()=>({pending:0})},loadGeneration:{current:4},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},modal:'new',newName:'Captured name',newSequencePreview:{records:[{id:'one',sequence:'ACGT'},{id:'two',sequence:'TTAA'}],fasta:true},applyAction,initialState,proposalApplicability:()=>({applicable:true})};
 const clone=value=>structuredClone(value);
 env.workspaceListRequest={current:null};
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
 const handlers=Function('env',`with(env){${bodies};return {newDocument,importData,copyDocument,publishSimulation,openSequenceProposal,applySequenceProposal,captureDocumentIntent};}`)(env);
 function hold(predicate){let release,held=false;const gate=new Promise(resolve=>{release=resolve;});env.gate=(...args)=>{if(!held&&predicate(...args)){held=true;return gate;}};return {release,ready:()=>held};}
 function chooseB(){env.loadGeneration.current++;env.work=env.workRef.current=db.get('B');session.observeOwner(modalOwnerKey('u','B'));}
 return {env,calls,requests,db,handlers,hold,chooseB};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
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
