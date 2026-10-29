import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createAuthSessionController} from '../shared/auth-session-controller.js';
import {createModalSession,modalOwnerKey} from '../shared/modal-session.js';
import {initialState,applyAction} from '../shared/model.js';
import {createWorkspacePublicationController} from '../src/workspace-publication-controller.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';
const source=await readFile(new URL('../src/workspace-auth-transitions.js',import.meta.url),'utf8');
const isolated=source.replace("import {api} from './api.js';",'').replace("import {readLocal} from '../shared/layout-preferences.js';",'').replace(/from '(\.\.?\/[^']+)'/g,(_,path)=>`from ${JSON.stringify(new URL('../src/'+path,import.meta.url).href)}`).replace('  function retireAuthWorkspace(','  const {api,readLocal,location,history}=environment;\n  function retireAuthWorkspace(');
const {createWorkspaceAuthTransitions,setup}=await import('data:text/javascript;base64,'+Buffer.from('let environment;export function setup(value){environment=value;}\n'+isolated).toString('base64'));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
const settle=async predicate=>{for(let tick=0;tick<40&&!predicate();tick++)await Promise.resolve();assert.ok(predicate());};
function fixture(){const guest={id:'u',name:'Guest',guest:true},account={id:'v',name:'Member',guest:false},session=createModalSession(modalOwnerKey('u','A')),calls=[],requests=[];let cookie=guest,actor=guest,gate=null,meFailure=false,listFailure=false,readFailure=false;
 const make=(id,owner)=>{const state=applyAction(initialState(),{id:'seed-'+id,type:'load',payload:{genome:'custom',chrom:id,start:0,sequence:'ACGTACGT',tracks:[]}});return {id,owner,revision:1,state,initial:state,events:[]};},db=new Map([['A',make('A','u')],['B',make('B','v')]]),original=db.get('A');
 const api=async(path,body)=>{requests.push({path,body});if(gate)await gate(path,body);if(path==='/auth/me'){if(meFailure)throw Error('session unavailable');return {user:structuredClone(cookie)};}if(path==='/auth/register'){cookie={...guest,name:body.name,guest:false};return {user:cookie};}if(path==='/auth/login'){cookie=account;return {user:account};}if(path==='/auth/logout'){cookie=null;return {ok:true};}if(path.startsWith('/workspaces/')){if(readFailure)throw Object.assign(Error('Saved workspace unavailable'),{status:503});return structuredClone(db.get(path.split('/')[2]));}throw Error('unexpected '+path);};
 const input={setNotice:value=>calls.push(['setNotice',value]),authController:{current:createAuthSessionController(api)},authFlight:{current:null},authIdentity:{current:{phase:'verified',userId:'u',user:guest,modalWorkspaceId:null}},workRef:{current:original},statusIdentity:{current:{workspaceId:'A',userId:'u'}},loadGeneration:{current:4},workspaceListRequest:{current:{pending:true}},viewTimer:{current:null},gestureSamples:{current:[{center:4}]},navigationPreviewRef:{current:{pending:true}},socket:{current:{close:()=>calls.push(['socket-close'])}},recoveryRetry:{current:{controller:{stop:()=>calls.push(['retry-stop'])}}},captureModalSession:()=>session.capture(),isCurrentModalSession:token=>session.isCurrent(token),invalidateModalOwner:(user,work)=>session.observeOwner(modalOwnerKey(user,work)),fetchWorkspaceList:async user=>{calls.push(['list',user]);if(listFailure)throw Error('catalog unavailable');return [...db.values()].filter(w=>w.owner===user);}};
 for(const name of ['setNavigationPreview','setWorkspaces','setPeers','setOnline','setPlaying','setAuthPhase','setAuthSessionError','setAuthDocumentError','setBusy','setHistoryIndex','setAuth'])input[name]=value=>calls.push([name,value]);input.setModal=value=>{session.intent();calls.push(['setModal',value]);};input.setWork=value=>{assert.equal(input.workRef.current,value);calls.push(['setWork',value?.id??null]);session.observeOwner(modalOwnerKey(actor?.id,value?.id??input.authIdentity.current.modalWorkspaceId));};input.setUser=value=>{actor=value;calls.push(['setUser',value]);session.observeOwner(modalOwnerKey(value?.id,input.workRef.current?.id??input.authIdentity.current.modalWorkspaceId));};input.accept=value=>{calls.push(['accept',value.id,input.workRef.current?.id===value.id]);if(input.workRef.current?.id!==value.id)input.loadGeneration.current++;input.workRef.current=value;input.statusIdentity.current.workspaceId=value.id;input.setWork(value);};setup({api,readLocal:()=>({workspaceId:'A'}),location:{search:'',pathname:'/'},history:{replaceState:()=>calls.push(['replaceHistory'])}});
 input.pauseReadRetryRecovery=identity=>calls.push(['sync-pause',identity,true]);
 input.readWorkspace=path=>api(path);
 return {input,calls,requests,session,original,db,create:patch=>createWorkspaceAuthTransitions({...input,...patch}),set meFailure(value){meFailure=value;},set listFailure(value){listFailure=value;},set readFailure(value){readFailure=value;},hold(path){const pending=deferred();gate=current=>current===path?pending.promise:undefined;return pending;}};
}

test('actual verified auth transition loads native saved DNA through the shared source producer before exact adoption',async()=>{
 const f=fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),originalFetch=globalThis.fetch,urls=[];
 for(const value of f.db.values())value.members=[{id:value.owner}];
 const publication=createWorkspacePublicationController({authRef:f.input.authIdentity,statusRef:f.input.statusIdentity,workRef:f.input.workRef,loadRef:f.input.loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),baseAccept=f.input.accept;
 publication.bindGovernor(governor);
 const accept=value=>{const token=publication.prepareAccept(value);assert.ok(token,'only original native candidate can be adopted as an owned source');baseAccept(value);assert.equal(token.commit(),true);};
 try{
  globalThis.fetch=async url=>{urls.push(url);assert.equal(f.input.authIdentity.current.phase,'verified');assert.equal(f.input.statusIdentity.current.userId,'v');const raw=f.db.get(url.split('/').at(-1)),text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
  await f.create({publicationOwner:publication,accept}).runAccountMutation('login',{});
  assert.deepEqual(urls,['/api/workspaces/B']);assert.equal(f.input.workRef.current.id,'B');assert.equal(f.input.workRef.current.state.sequence,f.db.get('B').state.sequence);assert.ok(publication.readSupport(f.input.workRef.current));assert.equal(f.calls.filter(call=>call[0]==='accept').length,1);assert.equal(f.requests.some(item=>item.path==='/workspaces/B'),false,'the unowned injected document reader was not used');assert.equal(governor.diagnostics().used.readers,0);
 }finally{publication.retire();governor.dispose();globalThis.fetch=originalFetch;}
});

test('actual auth factory is inert and reuses canonical cookie/session controller across fresh render callbacks',()=>{
 const f=fixture(),first=f.create(),second=f.create();assert.notEqual(first.runAccountMutation,second.runAccountMutation);assert.equal(f.requests.length,0);assert.equal(f.calls.length,0);assert.equal(f.input.workRef.current,f.original);assert.equal(f.input.authIdentity.current.phase,'verified');
});

test('verified bootstrap-style target read503 pins exact destination and retry is one GET with no list fallback or auth mutation',async()=>{
 const f=fixture();f.readFailure=true;await f.create().runAccountMutation('login',{});assert.equal(f.input.authIdentity.current.phase,'verified');assert.equal(f.input.workRef.current,null);assert.equal(f.input.authFlight.current.readTargetId,'B');assert.ok(f.calls.some(c=>c[0]==='setAuthDocumentError'&&c[1]==='Saved workspace unavailable'));assert.deepEqual(f.calls.at(-1),['setBusy','']);const before=f.requests.length;f.readFailure=false;await f.create({fetchWorkspaceList:()=>assert.fail('Pinned retry must not fetch list or create fallback')}).retryWorkspaceLoading();assert.deepEqual(f.requests.slice(before),[{path:'/workspaces/B',body:undefined}]);assert.equal(f.input.workRef.current.id,'B');assert.equal(f.requests.filter(r=>r.path==='/auth/login').length,1);
});
test('same-owner continuity503 and repeated retry retain identity until fresh GET succeeds without replaying registration',async()=>{
 const f=fixture();f.readFailure=true;await f.create().runAccountMutation('register',{name:'Saved'});const before=f.requests.length;await f.create().retryWorkspaceLoading();assert.equal(f.input.workRef.current,null);assert.equal(f.input.authIdentity.current.userId,'u');assert.equal(f.input.authFlight.current.readTargetId,'A');assert.deepEqual(f.requests.slice(before),[{path:'/workspaces/A',body:undefined}]);f.readFailure=false;await f.create().retryWorkspaceLoading();assert.equal(f.input.workRef.current.id,'A');assert.equal(f.requests.filter(r=>r.path==='/auth/register').length,1);assert.equal(f.calls.filter(c=>c[0]==='accept').length,1);
});
test('read-only retry without known target refreshes choices but cannot create join or load demonstration',async()=>{
 const f=fixture();f.listFailure=true;await f.create().runAccountMutation('login',{});f.listFailure=false;f.input.authFlight.current.join='old-invite';f.db.clear();const before=f.requests.length;await f.create().retryWorkspaceLoading();assert.deepEqual(f.requests.slice(before),[]);assert.equal(f.input.workRef.current,null);assert.ok(f.calls.some(c=>c[0]==='setAuthDocumentError'&&String(c[1]).includes('Choose a verified workspace')));
});

test('failed initial create with no returned ID cannot be repeated by workspace-loading retry',async()=>{
 const f=fixture();await f.create({fetchWorkspaceList:async()=>[]}).runAccountMutation('login',{});assert.equal(f.input.authIdentity.current.phase,'verified');assert.equal(f.input.workRef.current,null);assert.equal(f.input.authFlight.current.readTargetId,undefined);assert.equal(f.requests.filter(r=>r.path==='/workspaces'&&r.body).length,1);const before=f.requests.length;await f.create({fetchWorkspaceList:async()=>[]}).retryWorkspaceLoading();assert.equal(f.requests.length,before);assert.equal(f.requests.filter(r=>r.path==='/workspaces'&&r.body).length,1);assert.deepEqual(f.calls.at(-1),['setBusy','']);
});

test('actual auth transition retires actor/work/navigation synchronously before outstanding cookie mutation settles',async()=>{
 const f=fixture(),gate=f.hold('/auth/login'),pending=f.create().runAccountMutation('login',{});assert.equal(f.input.authIdentity.current.phase,'pending');assert.equal(f.input.workRef.current,null);assert.deepEqual(f.input.statusIdentity.current,{workspaceId:null,userId:null});assert.equal(f.input.workspaceListRequest.current,null);assert.equal(f.input.navigationPreviewRef.current,null);assert.deepEqual(f.input.gestureSamples.current,[]);assert.equal(f.input.loadGeneration.current,5);assert.deepEqual(f.calls.filter(c=>c[0]==='socket-close'||c[0]==='retry-stop'),[['socket-close'],['retry-stop']]);gate.resolve();await pending;assert.equal(f.input.authIdentity.current.userId,'v');assert.equal(f.input.workRef.current.id,'B');assert.equal(f.calls.find(c=>c[0]==='accept')[2],false);
});

test('actual same-account guest registration restores continuity only through fresh authoritative head and shared accept',async()=>{
 const f=fixture(),seed={id:'seed-A',type:'load',revision:1,userId:'u',payload:{genome:'custom',chrom:'A',start:0,sequence:'ACGTACGT',tracks:[]}};f.original.initial=initialState();f.original.events=[seed];f.original.state=applyAction(f.original.initial,seed);
 const event={id:'issued-before-verification',type:'batch',revision:2,userId:'u',payload:{actions:[{type:'edit',payload:{start:0,end:1,sequence:'T'}},{type:'track',payload:{id:'fresh-evidence',kind:'custom',features:[{id:'observation',start:0,end:1}]}}]}},freshA={...structuredClone(f.original),revision:2,state:applyAction(f.original.state,event),events:[...f.original.events,event]};f.db.set('A',freshA);assert.equal(f.original.revision,1);assert.notEqual(freshA,f.original);const accepted=f.input.accept;
 await f.create({accept:work=>{assert.equal(f.input.workRef.current,f.original,'restore exact continuity identity before accepting fresh head');assert.notEqual(work,f.original);accepted(work);}}).runAccountMutation('register',{name:'Saved user'});assert.equal(f.input.authIdentity.current.userId,'u');assert.equal(f.input.authIdentity.current.user.guest,false);assert.ok(f.requests.some(r=>r.path==='/workspaces/A'));assert.deepEqual(f.calls.filter(c=>c[0]==='accept'),[['accept','A',true]]);assert.equal(f.original.revision,1);assert.equal(f.original.state.sequence,'ACGTACGT');assert.equal(f.input.workRef.current.revision,2);assert.equal(f.input.workRef.current.state.sequence,'TCGTACGT');assert.deepEqual(f.input.workRef.current.state.tracks.find(track=>track.id==='fresh-evidence').features,[{id:'observation',start:0,end:1}]);assert.deepEqual(f.input.workRef.current.events.map(item=>item.id),['seed-A','issued-before-verification']);assert.equal(f.calls.some(c=>c[0]==='setHistoryIndex'),false);assert.deepEqual(f.calls.find(c=>c[0]==='setAuth')[1],{name:'',email:'',password:''});assert.equal(f.input.authIdentity.current.modalWorkspaceId,null);
});

test('verified owned registration announces Account saved independently of later document loading failure',{timeout:30000},async()=>{
 const f=fixture();f.listFailure=true;await f.create().runAccountMutation('register',{name:'Saved user'});
 assert.equal(f.input.authIdentity.current.user.guest,false);assert.deepEqual(f.calls.filter(call=>call[0]==='setNotice'),[['setNotice','Account saved']]);assert.ok(f.calls.some(call=>call[0]==='setAuthDocumentError'&&call[1]==='catalog unavailable'));assert.ok(f.calls.findIndex(call=>call[0]==='setNotice')<f.calls.findIndex(call=>call[0]==='list'));
});

test('held verified registration cannot announce success into newer modal or navigation intent',{timeout:30000},async()=>{
 for(const changed of ['modal','navigation']){const f=fixture(),gate=f.hold('/auth/register'),pending=f.create().runAccountMutation('register',{name:'Saved user'});try{if(changed==='modal')f.session.intent();else f.input.loadGeneration.current++;}finally{gate.resolve();await pending;}assert.equal(f.input.authIdentity.current.user.guest,false);assert.equal(f.calls.some(call=>call[0]==='setNotice'||call[0]==='setAuth'),false);assert.equal(f.calls.some(call=>call[0]==='setModal'&&call[1]===null),false);}
});

test('unknown verification and rejected registration never claim Account saved',{timeout:30000},async()=>{
 const unknown=fixture();unknown.meFailure=true;await unknown.create().runAccountMutation('register',{name:'Saved user'});assert.equal(unknown.input.authIdentity.current.phase,'unknown');assert.equal(unknown.calls.some(call=>call[0]==='setNotice'),false);
 const rejected=fixture();rejected.input.authController.current=createAuthSessionController(async(path)=>{if(path==='/auth/register')throw Error('Registration rejected');assert.equal(path,'/auth/me');return {user:{id:'u',name:'Guest',guest:true}};});await rejected.create().runAccountMutation('register',{name:'Saved user'});assert.equal(rejected.input.authIdentity.current.user.guest,true);assert.equal(rejected.calls.some(call=>call[0]==='setNotice'),false);assert.ok(rejected.calls.some(call=>call[0]==='setAuthSessionError'&&call[1]==='Registration rejected'));
});

test('actual modal intent change verifies durable new actor without stealing workspace focus or clearing newer auth input',async()=>{
 const f=fixture(),gate=f.hold('/auth/login'),pending=f.create().runAccountMutation('login',{});f.session.intent();gate.resolve();await pending;assert.equal(f.input.authIdentity.current.userId,'v');assert.equal(f.input.workRef.current,null);assert.equal(f.calls.some(c=>c[0]==='accept'||c[0]==='setAuth'),false);assert.ok(f.calls.some(c=>c[0]==='list'&&c[1]==='v'));assert.equal(f.requests.some(r=>r.path==='/workspaces/B'),false);
});

test('actual unknown verification blocks workspace access and preserves original error; document retry remains distinct',async()=>{
 const f=fixture();f.meFailure=true;await f.create().runAccountMutation('login',{});assert.equal(f.input.authIdentity.current.phase,'unknown');assert.equal(f.input.statusIdentity.current.userId,null);assert.equal(f.calls.some(c=>c[0]==='list'),false);assert.ok(f.calls.some(c=>c[0]==='setAuthSessionError'&&c[1]==='session unavailable'));f.meFailure=false;f.listFailure=true;await f.create().retrySessionCheck();assert.equal(f.input.authIdentity.current.phase,'verified');assert.ok(f.calls.some(c=>c[0]==='setAuthDocumentError'&&c[1]==='catalog unavailable'));f.listFailure=false;await f.create().retryWorkspaceLoading();assert.equal(f.input.workRef.current,null,'no pinned target: refresh list and require explicit choice');assert.equal(f.calls.some(c=>c[0]==='accept'),false);f.input.authFlight.current.readTargetId='B';await f.create().retryWorkspaceLoading();assert.equal(f.input.workRef.current.id,'B');assert.equal(f.calls.filter(c=>c[0]==='accept').length,1);
});

test('actual same-owner factory denies concurrent mutation using existing controller instead of dispatching a parallel cookie write',async()=>{
 const f=fixture(),gate=f.hold('/auth/login'),first=f.create(),pending=first.runAccountMutation('login',{});await f.create().runAccountMutation('logout',{});assert.equal(f.requests.some(r=>r.path==='/auth/logout'),false);assert.ok(f.calls.some(c=>c[0]==='setAuthSessionError'&&c[1]));gate.resolve();await pending;assert.equal(f.input.workRef.current.id,'B');
});

test('App constructs auth transitions at original controller position and preserves bootstrap effect/deps and canonical refs',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),factory=app.indexOf('=createWorkspaceAuthTransitions('),record=app.indexOf('=createWorkspaceListController('),bootstrap=app.indexOf('  useWorkspaceBootstrap(');assert.ok(record>=0&&record<factory&&factory<bootstrap);assert.match(await readFile(new URL('../src/use-workspace-session-lifecycle.js',import.meta.url),'utf8'),/const context=retireAuthWorkspace\(handle,'bootstrap'\);\s*await finishAuthSession\(handle,context,\(\)=>!dead\)/);assert.match(app,/authController=useRef\(null\),authIdentity=useRef/);assert.doesNotMatch(source,/useState|useRef|useEffect|useMemo|createAuthSessionController/);assert.doesNotMatch(app,/function (retireAuthWorkspace|loadAuthenticatedWorkspace|finishAuthSession|runAccountMutation|retrySessionCheck|retryWorkspaceLoading)\(/);
});

for(const kind of ['create','join'])test('actual auth '+kind+' reads original unknown-id POST through native source producer',async()=>{
 const f=fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),originalFetch=globalThis.fetch,requests=[],raw=structuredClone(f.db.get('B'));raw.id='native-born';raw.members=['v'];raw.roles={v:'owner'};
 const publication=createWorkspacePublicationController({authRef:f.input.authIdentity,statusRef:f.input.statusIdentity,workRef:f.input.workRef,loadRef:f.input.loadGeneration,policy:policy.evidence,schedule:()=>Promise.resolve()}),baseAccept=f.input.accept;publication.bindGovernor(governor);
 try{
  globalThis.fetch=async(url,options)=>{requests.push({url,method:options.method});assert.equal(options.headers['X-BioLens-Owned-Source'],'birth-v1');assert.equal(governor.diagnostics().used.readers,1);const text=JSON.stringify(raw);return new Response(text,{status:kind==='create'?201:200,headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};
  await f.create({publicationOwner:publication,fetchWorkspaceList:async()=>{if(kind==='join')f.input.authFlight.current.join='invite';return [];},accept:value=>{const token=publication.prepareAccept(value);assert.ok(token);baseAccept(value);assert.equal(token.commit(),true);}}).runAccountMutation('login',{});
  assert.deepEqual(requests,[{url:kind==='create'?'/api/workspaces':'/api/join',method:'POST'}]);assert.equal(f.input.workRef.current.id,'native-born');assert.ok(publication.readSupport(f.input.workRef.current));assert.equal(f.requests.some(row=>row.path==='/join'||row.path==='/workspaces'),false);
 }finally{publication.retire();governor.dispose();globalThis.fetch=originalFetch;}
});
