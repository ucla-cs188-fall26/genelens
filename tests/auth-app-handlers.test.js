import {retireDocumentOpenRead} from '../src/document-open-read.js';
import test from 'node:test';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAuthSessionController} from '../shared/auth-session-controller.js';
import {createNeverIssuedFailure} from '../shared/never-issued-operation.js';
import * as recoveryJournal from '../src/recovery-journal.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {initialState,applyAction} from '../shared/model.js';
import {activateWorkspaceFieldActor} from '../src/workspace-field-owner.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
function extract(start,end){const at=source.indexOf(start),stop=source.indexOf(end,at);assert.ok(at>=0,start);assert.ok(stop>at,end);return source.slice(at,stop);}
const authSource=await readFile(new URL('../src/workspace-auth-transitions.js',import.meta.url),'utf8');
const listSource=await readFile(new URL('../src/workspace-list-controller.js',import.meta.url),'utf8');
const authContinuitySource=authSource.slice(authSource.indexOf('const continuityFunding='),authSource.indexOf('// Per-render callbacks'));
const bodies=authContinuitySource+listSource.slice(listSource.indexOf('  async function fetchWorkspaceList('),listSource.indexOf('  return {fetchWorkspaceList,'))+extract('  function pauseReadRetryRecovery(','  const {retireAuthWorkspace,')+authSource.slice(authSource.indexOf('  function releaseAuthContinuity('),authSource.indexOf('  return {retireAuthWorkspace,'))+extract('  async function signIn(','  async function share(');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const guest={id:'u',name:'Guest',guest:true},account={id:'v',name:'Other account',guest:false},calls=[],requests=[],session=createModalSession(modalOwnerKey('u','A')),db=new Map();let cookie=guest;
 const make=(id,owner)=>({id,owner,roles:{},revision:1,events:[],state:applyAction(initialState(),{id:'load-'+id,type:'load',payload:{genome:'custom',chrom:id,start:0,sequence:'ACGTACGT',source:'SIMULATED'}})});db.set('A',make('A','u'));db.set('B',make('B','v'));
 const old=structuredClone(db.get('A')),env={user:guest,work:old,workRef:{current:old},authIdentity:{current:{phase:'verified',userId:'u',user:guest,modalWorkspaceId:null}},authFlight:{current:null},authController:{current:null},statusIdentity:{current:{userId:'u',workspaceId:'A'}},workspaceListRequest:{current:null},loadGeneration:{current:4},navigationPreviewRef:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},socket:{current:{close:()=>calls.push(['socket-close'])}},recoveryRetry:{current:null},location:{search:'',pathname:'/'},history:{replaceState:()=>{}},authMode:'register',auth:{name:'Saved user',email:'original@example.test',password:'valid password'},authPhase:'verified',modal:'auth',range:{start:2,end:4},readLocal:()=>({workspaceId:'A'}),geneExons:()=>[]};
 env.activateWorkspaceFieldActor=activateWorkspaceFieldActor;env.retireDocumentOpenRead=retireDocumentOpenRead;env.documentOpenRead={current:null};
 // These original auth-continuity fixtures inject a semantic document reader;
 // omit the optional native source producer explicitly. Its real composition
 // is exercised in workspace-auth-transition-factory.test.js.
 env.publicationOwner=undefined;
 env.api=async(path,body)=>{
  const actor=cookie;requests.push({path,body:structuredClone(body),actor:actor?.id});await env.gate?.(path,body);
  if(path==='/auth/me'){if(env.meError)throw Error('Session unavailable');return {user:structuredClone(cookie)};}
  if(path==='/auth/register'){cookie={...guest,name:body.name,guest:false};return {user:structuredClone(cookie)};}
  if(path==='/auth/login'){cookie=account;return {user:account};}
  if(path==='/auth/logout'){cookie=null;return {ok:true};}
  if(path==='/auth/guest'){cookie={id:'g2',name:'New guest',guest:true};return {user:cookie};}
  if(path==='/workspaces'&&body===undefined){if(env.listError)throw Error('Workspace catalog unavailable');return [...db.values()].filter(w=>w.owner===actor?.id).map(w=>({id:w.id,name:w.state.name}));}
  const match=path.match(/^\/workspaces\/([^/]+)$/);if(match){const w=db.get(match[1]);assert.ok(w);assert.equal(w.owner,actor.id);return structuredClone(w);}
  throw Error('Unexpected request '+path);
 };
 env.authController.current=createAuthSessionController(env.api);
 env.readWorkspace=path=>env.api(path);
 env.setSyncPaused=(identity,paused)=>calls.push(['sync-pause',identity,paused]);
 env.setModal=value=>{session.intent();env.modal=typeof value==='function'?value(env.modal):value;calls.push(['modal',env.modal]);};env.captureModalSession=()=>session.capture();env.isCurrentModalSession=token=>session.isCurrent(token);env.invalidateModalOwner=(u,w)=>session.observeOwner(modalOwnerKey(u,w));
 env.setWork=value=>{env.work=value;calls.push(['work',value?.id??null]);session.observeOwner(modalOwnerKey(env.user?.id,value?.id??env.authIdentity.current.modalWorkspaceId));};
 env.setUser=value=>{env.user=value;calls.push(['user',value?.id??null]);session.observeOwner(modalOwnerKey(value?.id,env.workRef.current?.id??env.authIdentity.current.modalWorkspaceId));};
 env.setAuth=next=>{env.auth=typeof next==='function'?next(env.auth):next;calls.push(['auth',structuredClone(env.auth)]);};env.setAuthMode=value=>{env.authMode=value;};
 for(const [name,key] of [['setAuthPhase','authPhase'],['setBusy','busy'],['setAuthSessionError','sessionError'],['setAuthDocumentError','documentError'],['setWorkspaces','workspaces']])env[name]=value=>{env[key]=value;calls.push([name,value]);};
 for(const name of ['setNavigationPreview','setPeers','setOnline','setPlaying','setHistoryIndex','setStream','setNotice','fail'])env[name]=(...args)=>calls.push([name,...args]);
 env.accept=w=>{const same=env.workRef.current?.id===w.id;calls.push(['accept',w.id,w.revision,same]);if(!same){env.loadGeneration.current++;env.invalidateModalOwner(env.statusIdentity.current.userId,w.id);}env.workRef.current=w;env.setWork(w);env.statusIdentity.current.workspaceId=w.id;};
 env.readSavedWorkspace=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:env.workRef,statusIdentity:env.statusIdentity,loadGeneration:env.loadGeneration,readAccept:()=>env.accept,setStatus(){},request:(...args)=>env.api(...args)}).readSavedWorkspace;
 const handlers=Function('env',`with(env){${bodies};return {retireAuthWorkspace,finishAuthSession,releaseAuthContinuity,runAccountMutation,retrySessionCheck,retryWorkspaceLoading,changeAuthField,changeAuthMode,changeWorkspace,signIn,signOut};}`)(env);
 function hold(predicate){let release,held=false;const gate=new Promise(resolve=>{release=resolve;});env.gate=(...args)=>{if(!held&&predicate(...args)){held=true;return gate;}};return {release,ready:()=>held};}
 return {env,calls,requests,db,handlers,hold};
}
test('actual same-ID registration retires editing immediately and restores fresh head without resetting context',async()=>{
 const f=fixture(),gate=f.hold(path=>path==='/auth/register'),p=f.handlers.signIn({preventDefault(){}});assert.equal(f.env.workRef.current,null);assert.equal(f.env.statusIdentity.current.userId,null);assert.equal(f.env.work,null);await tick();
 const before=f.db.get('A'),event={id:'issued-edit',userId:'u',type:'edit',revision:2,payload:{start:0,end:1,sequence:'T'}};f.db.set('A',{...before,state:applyAction(before.state,event),events:[...before.events,event],revision:2});gate.release();await p;
 assert.equal(f.env.user.id,'u');assert.equal(f.env.user.guest,false);assert.equal(f.env.workRef.current.state.sequence,'TCGTACGT');assert.deepEqual(f.calls.filter(x=>x[0]==='accept'),[['accept','A',2,true]]);assert.deepEqual(f.env.range,{start:2,end:4});assert.deepEqual(f.env.auth,{name:'',email:'',password:''});assert.equal(f.requests.filter(r=>r.path==='/auth/register').length,1);assert.ok(f.requests.some(r=>r.path==='/workspaces/A'));
});
test('actual StrictMode surviving bootstrap subscriber publishes once and stale old handle cannot republish',async()=>{
 const f=fixture(),gate=f.hold(path=>path==='/auth/me');f.env.user=null;f.env.work=f.env.workRef.current=null;f.env.authIdentity.current={phase:'pending',userId:null,modalWorkspaceId:null};f.env.statusIdentity.current={userId:null};
 const first=f.env.authController.current.bootstrap(),context=f.handlers.retireAuthWorkspace(first,'bootstrap'),dead=f.handlers.finishAuthSession(first,context,()=>false),second=f.env.authController.current.bootstrap(),live=f.handlers.finishAuthSession(second,f.handlers.retireAuthWorkspace(second,'bootstrap'));await tick();gate.release();await Promise.all([dead,live]);assert.equal(f.calls.filter(x=>x[0]==='user').length,1);assert.equal(f.env.workRef.current.id,'A');
 await f.handlers.runAccountMutation('login',{});const published=f.calls.filter(x=>x[0]==='user').length;await f.handlers.finishAuthSession(first,context);assert.equal(f.calls.filter(x=>x[0]==='user').length,published);assert.equal(f.env.user.id,'v');
});
test('actual pending modal close/reopen and edited credentials retain draft while verified new actor gets explicit workspace choice',async()=>{
 const f=fixture(),gate=f.hold(path=>path==='/auth/login'),p=f.handlers.runAccountMutation('login',{email:'submitted',password:'captured'});await tick();f.env.setModal(null);f.env.setModal('auth');f.handlers.changeAuthField('email','new draft@example.test');await f.handlers.signOut();assert.equal(f.requests.filter(r=>r.path==='/auth/logout').length,0);gate.release();await p;
 assert.equal(f.env.user.id,'v');assert.equal(f.env.workRef.current,null);assert.equal(f.env.busy,'');assert.equal(f.env.modal,'auth');assert.equal(f.env.auth.email,'new draft@example.test');assert.deepEqual(f.env.workspaces.map(w=>w.id),['B']);assert.equal(f.calls.some(x=>x[0]==='accept'),false);
 f.env.setModal(null);await f.handlers.changeWorkspace({target:{value:'B'}});assert.equal(f.env.workRef.current.id,'B');assert.equal(f.requests.find(r=>r.path==='/auth/login').body.email,'submitted');
});
test('actual UNKNOWN gates document and account mutation then GET-only retry reconciles without repeating registration',async()=>{
 const f=fixture();f.env.meError=true;await f.handlers.runAccountMutation('register',f.env.auth);assert.equal(f.env.authPhase,'unknown');assert.equal(f.env.workRef.current,null);assert.equal(f.env.statusIdentity.current.userId,null);await f.handlers.runAccountMutation('login',{});assert.equal(f.requests.some(r=>r.path==='/auth/login'),false);
 f.env.meError=false;await f.handlers.retrySessionCheck();assert.equal(f.env.authPhase,'verified');assert.equal(f.env.user.id,'u');assert.equal(f.env.workRef.current.id,'A');assert.equal(f.requests.filter(r=>r.path==='/auth/register').length,1);assert.equal(f.requests.filter(r=>r.path==='/auth/me').length,2);assert.equal(f.env.auth.email,'original@example.test','GET recovery must not clear the prior author draft as a claimed auth success');
});
test('actual known-session workspace failure retries document loading, not auth or cookie mutation',async()=>{
 const f=fixture();f.env.listError=true;await f.handlers.runAccountMutation('register',f.env.auth);assert.equal(f.env.authPhase,'verified');assert.equal(f.env.workRef.current,null);assert.match(f.env.documentError,/catalog unavailable/);f.env.listError=false;await f.handlers.retryWorkspaceLoading();assert.equal(f.env.workRef.current,null,'list retry without target must not fall back or create');await f.handlers.changeWorkspace({target:{value:'A'}});assert.equal(f.env.workRef.current.id,'A');assert.equal(f.requests.filter(r=>r.path==='/auth/register').length,1);assert.equal(f.requests.filter(r=>r.path==='/auth/me').length,1);
});
test('actual old verified workspace GET cannot publish after a newer serialized account mutation',async()=>{
 const f=fixture(),gate=f.hold(path=>path==='/workspaces/A'),first=f.handlers.runAccountMutation('register',f.env.auth);await tick();assert.equal(gate.ready(),true);await f.handlers.runAccountMutation('login',{});assert.equal(f.env.user.id,'v');assert.equal(f.env.workRef.current.id,'B');gate.release();await first;assert.deepEqual(f.calls.filter(x=>x[0]==='accept').map(x=>x[1]),['B']);assert.equal(f.env.workRef.current.id,'B');
});
test('actual action and background result entry reject unverified actor before private view or HTTP paths',async()=>{
 const transport=await readFile(new URL('../src/workspace-transport.js',import.meta.url),'utf8'),science=await readFile(new URL('../src/workspace-science.js',import.meta.url),'utf8'),actionBody=transport.slice(transport.indexOf('  function action('),transport.indexOf('  return {accept,action};')),recordBody=science.slice(science.indexOf('  async function recordAnalysis('),science.indexOf('  async function applySequenceProposal(')),user={id:'u'},statusIdentity={current:{userId:null}};
 const workRef={current:null},historyIndex=null,readCommittedHistory=()=>null;
 const action=Function('user','statusIdentity','workRef','historyIndex','readCommittedHistory','createNeverIssuedFailure','recoveryJournal',actionBody+';return action;')(user,statusIdentity,workRef,historyIndex,readCommittedHistory,createNeverIssuedFailure,recoveryJournal);await assert.rejects(action('view',{center:100}),/Verify the current browser session/);
 const record=Function('user','statusIdentity',recordBody+';return recordAnalysis;')(user,statusIdentity);await assert.rejects(record('analysis',{},'A'),/account changed/);
});
