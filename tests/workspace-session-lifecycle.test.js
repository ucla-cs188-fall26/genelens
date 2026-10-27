import test from 'node:test';
import {createSavedWorkspaceReader} from '../src/use-workspace-saved-read.js';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceBootstrap,useWorkspaceSocket} from '../src/use-workspace-session-lifecycle.js';
import {initialState,applyAction} from '../shared/model.js';
import {api} from '../src/api.js';
import {createWorkspacePublicationOwner,workspacePublicationScope,readOwnedWorkspacePublication} from '../src/owned-workspace-publication.js';
import {createEvidenceResourceGovernor} from '../shared/evidence-resource-governor.js';
import {evidenceRuntimePolicy} from '../shared/evidence-runtime-policy.js';
import {workspaceJSONShape,WORKSPACE_SHAPE_HEADER} from '../server/workspace-json-publication.js';

const workspace=(id='A')=>({id,revision:0,events:[],state:initialState()});
async function fixture({bootstrap=false,fetcher}={}){
 const keys=['WebSocket','location','fetch','IS_REACT_ACT_ENVIRONMENT'],saved=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const nativeSet=globalThis.setTimeout,nativeClear=globalThis.clearTimeout,sockets=[],timers=new Map(),calls=[];let next=0,props;
 class Socket{constructor(url){this.url=url;this.closed=0;sockets.push(this);}close(){this.closed++;this.onclose?.();}message(value){this.onmessage?.({data:JSON.stringify(value)});}}
 Object.assign(globalThis,{WebSocket:Socket,location:{protocol:'https:',host:'example.test'},IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,options)=>{calls.push(['fetch',url,options]);return {ok:true,json:async()=>fetcher?fetcher(url):url==='/api/organisms'?['human']:workspace()};}});
 globalThis.setTimeout=(fn,delay,...args)=>delay===1500?(timers.set(++next,fn),next):nativeSet(fn,delay,...args);
 globalThis.clearTimeout=id=>{if(timers.has(id))timers.delete(id);else nativeClear(id);};
 const work=workspace(),socket={current:null},workRef={current:work},followingRef={current:'peer'},viewRef={current:{center:5,span:10}},statusIdentity={current:{userId:'u'}};
 props={work,user:{id:'u'},socket,workRef,statusIdentity,followingRef,viewRef,accept:value=>{calls.push(['accept',value]);if(!workRef.current||workRef.current.id!==value.id||value.revision>=workRef.current.revision)workRef.current=value;},setOnline:value=>calls.push(['online',value]),setPeers:value=>calls.push(['peers',value]),setWork:value=>calls.push(['work',value]),setLocalBrowse:value=>calls.push(['browse',value]),setView:value=>calls.push(['view',value]),fail:value=>calls.push(['fail',value]),authController:{current:{bootstrap:()=>{calls.push(['bootstrap']);return {accepted:true};}}},retireAuthWorkspace:(handle,reason)=>{calls.push(['retire',reason]);return {handle};},finishAuthSession:(handle,context,alive)=>{calls.push(['finish',alive]);return Promise.resolve();},setOrganisms:value=>calls.push(['organisms',value])};
 function Harness(input){if(bootstrap)useWorkspaceBootstrap(input);else useWorkspaceSocket(input);return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 return {calls,sockets,timers,socket,workRef,statusIdentity,followingRef,viewRef,get props(){return props;},async render(change={}){props={...props,...change};if(Object.hasOwn(change,'user'))statusIdentity.current={userId:change.user?.id};await act(async()=>root.render(React.createElement(Harness,props)));},async close(){try{await act(async()=>root.unmount());}finally{globalThis.setTimeout=nativeSet;globalThis.clearTimeout=nativeClear;for(const [key,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}};
}

test('actual bootstrap mounts once, preserves initial callback capture and retires alive subscriber on cleanup',async()=>{
 const f=await fixture({bootstrap:true});let alive;try{await f.render();alive=f.calls.find(c=>c[0]==='finish')[1];assert.equal(alive(),true);assert.deepEqual(f.calls.filter(c=>['bootstrap','retire','organisms'].includes(c[0])).map(c=>c[0]),['bootstrap','retire','organisms']);await f.render({finishAuthSession(){throw Error('must not restart');},work:workspace('B')});assert.equal(f.calls.filter(c=>c[0]==='bootstrap').length,1);assert.equal(f.calls.filter(c=>c[0]==='fetch').length,1);}finally{await f.close();assert.equal(alive(),false);}
});

test('actual bootstrap cleanup suppresses late organism publication without cancelling canonical auth promise',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),f=await fixture({bootstrap:true,fetcher:()=>pending});await f.render();const alive=f.calls.find(c=>c[0]==='finish')[1];await f.close();release(['late']);await Promise.resolve();await Promise.resolve();await Promise.resolve();assert.equal(alive(),false);assert.equal(f.calls.some(c=>c[0]==='organisms'),false);
});

test('actual socket retains one canonical connection on same IDs and cleans/reconnects only original dependencies',async()=>{
 const f=await fixture();try{await f.render();const first=f.sockets[0];assert.equal(f.socket.current,first);assert.equal(first.url,'wss://example.test/socket?workspace=A');await f.render({work:{...f.props.work,revision:9},user:{id:'u',name:'renamed'},accept(){throw Error('new callback must not replace capture');}});assert.equal(f.sockets.length,1);const captured={...workspace(),name:'captured'};first.message({type:'sync',workspace:captured});assert.deepEqual(f.calls.at(-1),['accept',captured]);first.onopen();assert.deepEqual(f.calls.at(-1),['online',true]);first.onclose();assert.equal(f.timers.size,1);const retry=[...f.timers.values()][0];f.timers.clear();retry();assert.equal(f.sockets.length,2);await f.render({user:{id:'other'}});assert.equal(f.sockets[1].closed,1);assert.equal(f.sockets.length,3);assert.equal(f.timers.size,0);assert.ok(f.calls.some(call=>call[0]==='peers'&&call[1].length===0));assert.deepEqual(f.calls.at(-1),['online',false]);}finally{await f.close();assert.equal(f.sockets.at(-1).closed,1);assert.equal(f.timers.size,0);}
});

test('actual owned socket sync uses admitted GET bytes and keeps identical native source identity while refreshing changed metadata',async()=>{
 const f=await fixture(),policy=evidenceRuntimePolicy('desktop-wire-logical-v2-selected'),governor=createEvidenceResourceGovernor(policy.aggregate),authRef={current:{phase:'verified',userId:'u'}},loadGeneration={current:0},owner=createWorkspacePublicationOwner({actorId:'u',sessionToken:{},authRef,statusRef:f.statusIdentity,workRef:f.workRef,loadRef:loadGeneration,governor,policy:policy.evidence,priority:'foreground',retainTransportBytes:true,schedule:()=>Promise.resolve()}),scope=workspacePublicationScope(owner),raw={...workspace(),members:[{id:'u'}]},reads=[],statuses=[];let cap,held,requests=0;
 const accept=value=>{const token=owner.prepareAccept(value);f.workRef.current=value;if(token)assert.equal(token.commit(),true);else owner.forgetCurrent(value);f.calls.push(['accept',value]);};
 try{globalThis.fetch=async()=>{requests++;assert.equal(governor.diagnostics().used.readers,1,'the original native reader is admitted before refresh fetch');const text=JSON.stringify(raw);return new Response(text,{headers:{[WORKSPACE_SHAPE_HEADER]:JSON.stringify(workspaceJSONShape(text))}});};cap=await owner.beginRead({workspaceId:'A',isCurrent:()=>true});const first=await api('/workspaces/A',undefined,{workspacePublication:cap});accept(first);owner.finishRead(cap);cap=null;held=await readOwnedWorkspacePublication(first,scope).acquire();const before=governor.diagnostics().used;
  const reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:f.workRef,statusIdentity:f.statusIdentity,authIdentity:authRef,loadGeneration,readAccept:()=>accept,setStatus:value=>statuses.push(value),publicationOwner:owner}),readSavedWorkspace=options=>{reads.push(options);return reader.readSavedWorkspace(options);};await f.render({work:first,accept,publicationOwner:owner,readSavedWorkspace,loadGeneration});const ws=f.sockets[0];await act(async()=>ws.message({type:'sync',workspace:raw}));assert.equal(f.workRef.current===first,true,'an unowned socket graph must not replace the actual native source');assert.equal(held.isCurrent(),true);assert.equal(ws.url,'wss://example.test/socket?workspace=A&source=owned-get');
  await act(async()=>ws.message({type:'sync',workspaceId:'A'}));assert.equal(reads.at(-1).reason,'socket-sync');assert.equal(reads.at(-1).isCurrent(),true);assert.equal(f.workRef.current,first);assert.equal(held.isCurrent(),true);assert.deepEqual(governor.diagnostics().used,before);assert.equal(statuses.at(-1),null);
  await act(async()=>ws.message({type:'sync',workspace:{...raw,state:{...raw.state,name:'unowned socket clone'}}}));assert.equal(f.workRef.current,first);assert.notEqual(f.workRef.current.state.name,'unowned socket clone');assert.equal(held.isCurrent(),true);
  raw.state.name='Actual changed server metadata';await act(async()=>ws.message({type:'sync',workspaceId:'A'}));assert.notEqual(f.workRef.current,first);assert.equal(f.workRef.current.revision,first.revision);assert.equal(f.workRef.current.state.name,raw.state.name);assert.ok(readOwnedWorkspacePublication(f.workRef.current,scope));assert.equal(held.isCurrent(),false);
  const count=requests;ws.message({type:'sync',workspaceId:'wrong'});assert.equal(requests,count);assert.match(f.calls.at(-1)[1],/does not match/);f.statusIdentity.current={userId:'other'};ws.message({type:'sync',workspaceId:'A'});assert.equal(requests,count);assert.equal(reads.at(-1).isCurrent(),false);
 }finally{if(cap)owner.finishRead(cap);held?.release();owner.retire();governor.dispose();await f.close();}
});

test('actual socket handles sync, presence, member updater and sequential follow view before revision gap fetch',async()=>{
 const f=await fixture();try{await f.render();const ws=f.sockets[0];ws.message({type:'sync',workspace:{...workspace(),name:'synced'}});assert.equal(f.calls.at(-1)[1].name,'synced');ws.message({type:'presence',peers:['peer']});assert.deepEqual(f.calls.at(-1),['peers',['peer']]);ws.message({type:'members',members:['member']});assert.deepEqual(f.calls.at(-1)[1]({id:'A'}),{id:'A',members:['member']});const event={id:'e1',revision:1,type:'view',userId:'peer',time:123,payload:{center:20,span:40,untrusted:'omit'}};ws.message({type:'event',revision:1,event});const accepted=f.calls.find(c=>c[0]==='accept'&&c[1].revision===1)[1];assert.notEqual(accepted.events[0],event,'wire payload is parsed, not the caller object');assert.deepEqual(accepted.events,[event]);assert.equal(accepted.updatedAt,123);assert.deepEqual(f.viewRef.current,{center:20,span:40});await act(async()=>{ws.message({type:'event',revision:4,event:{...event,id:'gap4',revision:4}});});assert.ok(f.calls.some(c=>c[0]==='fetch'&&c[1]==='/api/workspaces/A'));}finally{await f.close();}
});

test('actual socket stopped/current-work guards reject late messages and cleanup clears pending reconnect',async()=>{
 const f=await fixture();try{await f.render();const ws=f.sockets[0];f.workRef.current=workspace('B');const count=f.calls.length;ws.message({type:'presence',peers:['wrong']});assert.equal(f.calls.length,count);f.workRef.current=f.props.work;ws.onclose();assert.equal(f.timers.size,1);await f.render({work:null});assert.equal(f.timers.size,0);const after=f.calls.length;ws.message({type:'sync',workspace:{id:'late'}});assert.equal(f.calls.length,after);}finally{await f.close();}
});

test('App preserves bootstrap then socket registration before viewport and canonical shared refs',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/use-workspace-session-lifecycle.js',import.meta.url),'utf8');const auth=app.indexOf('=createWorkspaceAuthTransitions('),boot=app.indexOf('  useWorkspaceBootstrap('),socket=app.indexOf('  useWorkspaceSocket('),viewport=app.indexOf('  const {scientific:referenceAccess,read:referenceReadAccess}=useReferenceViewport(');assert.ok(auth<boot&&boot<socket&&socket<viewport);assert.match(source,/\}, \[\]\)/);assert.match(source,/\[work\?\.id, user\?\.id\]/);assert.match(app,/socket = useRef\(null\)/);assert.doesNotMatch(source,/useRef|useState|useMemo|createAuthSessionController/);assert.doesNotMatch(app,/new WebSocket\(/);
});

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
test('actual socket gap unavailable read exposes GET-only retry without online handshake or event replay',async()=>{
 const f=await fixture(),reads=[],statuses=[],generation={current:1};let available=false;const reader=createSavedWorkspaceReader({owner:{current:{alive:true}},workRef:f.workRef,statusIdentity:f.statusIdentity,loadGeneration:generation,readAccept:()=>f.props.accept,setStatus:value=>statuses.push(value),request:async url=>{reads.push(url);if(!available)throw Object.assign(Error('Saved head unavailable'),{status:503});return {...workspace(),revision:4};}});
 try{await f.render({readSavedWorkspace:reader.readSavedWorkspace,loadGeneration:generation});await act(async()=>f.sockets[0].message({type:'event',revision:4,event:{id:'gap',revision:4}}));assert.equal(statuses.at(-1).status,'unavailable');assert.equal(f.calls.some(c=>c[0]==='accept'),false);const online=f.calls.filter(c=>c[0]==='online').length;available=true;await reader.retrySavedWorkspace();assert.equal(f.workRef.current.revision,4);assert.equal(f.calls.filter(c=>c[0]==='online').length,online);assert.equal(f.sockets.length,1);assert.deepEqual(reads,['/workspaces/A','/workspaces/A']);assert.equal(f.calls.filter(c=>c[0]==='fetch').length,0);
 }finally{await f.close();}
});
test('actual socket gap refresh cannot accept or report error after canonical workspace or actor changes before passive cleanup',async()=>{
 for(const owner of ['workspace','actor'])for(const rejected of [false,true]){const gate=deferred(),f=await fixture({fetcher:()=>gate.promise});try{await f.render();const ws=f.sockets[0];ws.message({type:'event',revision:4,event:{id:'gap',revision:4}});assert.ok(f.calls.some(call=>call[0]==='fetch'));if(owner==='workspace')f.workRef.current=workspace('B');else f.statusIdentity.current={userId:'new-actor'};const before=f.calls.length;await act(async()=>{if(rejected)gate.reject(Error('Old A failed'));else gate.resolve({...workspace(),revision:4});});assert.equal(f.calls.slice(before).some(call=>['accept','fail'].includes(call[0])),false);assert.equal(f.workRef.current.id,owner==='workspace'?'B':'A');}finally{await f.close();}}
});

test('actual current socket gap accepts full workspace but rejects wrong response identity and keeps useful failures',async()=>{
 for(const mode of ['current','wrong','error']){const gate=deferred(),f=await fixture({fetcher:()=>gate.promise});try{await f.render();f.sockets[0].message({type:'event',revision:4,event:{id:'gap',revision:4}});await act(async()=>{if(mode==='error')gate.reject(Error('Current refresh failed'));else gate.resolve({...workspace(mode==='wrong'?'B':'A'),revision:4});});if(mode==='current'){assert.equal(f.workRef.current.id,'A');assert.equal(f.workRef.current.revision,4);}else{assert.equal(f.calls.some(call=>call[0]==='accept'),false);assert.match(f.calls.find(call=>call[0]==='fail')[1],mode==='wrong'?/does not match/:/Current refresh failed/);}}finally{await f.close();}}
});

test('actual current handshake starts offline and obsolete socket callbacks cannot replace new connection status',async()=>{
 const f=await fixture();try{await f.render();const first=f.sockets[0];first.onopen();assert.deepEqual(f.calls.at(-1),['online',true]);f.workRef.current=workspace('B');await f.render({work:f.workRef.current});const second=f.sockets[1];assert.deepEqual(f.calls.at(-1),['online',false]);second.onopen();assert.deepEqual(f.calls.at(-1),['online',true]);const count=f.calls.length;first.onclose();first.onopen();first.message({type:'presence',peers:['old']});assert.equal(f.calls.length,count);assert.equal(f.timers.size,0);second.onclose();assert.deepEqual(f.calls.at(-1),['online',false]);assert.equal(f.timers.size,1);}finally{await f.close();}
});

test('actual reconnect rechecks actor before dispatch and same-effect obsolete socket cannot publish after replacement',async()=>{
 const f=await fixture();try{await f.render();const first=f.sockets[0];first.onclose();const retry=[...f.timers.values()][0];f.timers.clear();retry();const second=f.sockets[1],before=f.calls.length;first.onopen();first.onclose();first.message({type:'sync',workspace:workspace()});assert.equal(f.calls.length,before);assert.equal(f.socket.current,second);second.onclose();const later=[...f.timers.values()][0];f.statusIdentity.current={userId:'new'};later();assert.equal(f.sockets.length,2);}finally{await f.close();}
});

test('actual cleanup closes captured socket only and never clears or closes a newer canonical socket',async()=>{
 const f=await fixture();await f.render();const old=f.sockets[0],newer={closed:0,close(){this.closed++;}};f.socket.current=newer;await f.close();assert.equal(old.closed,1);assert.equal(newer.closed,0);assert.equal(f.socket.current,newer);
});

test('actual delayed member updater and invalid sync obey canonical socket ownership',async()=>{
 const f=await fixture();try{await f.render();const ws=f.sockets[0];ws.message({type:'members',members:['old']});const updater=f.calls.at(-1)[1];f.workRef.current=workspace('B');const current={id:'B',members:['new']};assert.equal(updater(current),current);f.workRef.current=workspace();ws.message({type:'sync',workspace:workspace('wrong')});assert.equal(f.calls.some(call=>call[0]==='accept'),false);assert.match(f.calls.at(-1)[1],/does not match/);}finally{await f.close();}
});

test('actual socket rejects cross-generation envelope and duplicate IDs without double-applying distinct DNA edits',async()=>{
 const f=await fixture();try{const loaded=applyAction(initialState(),{id:'load',type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT'}}),first={id:'first',type:'edit',revision:1,userId:'peer',time:1,payload:{start:0,end:0,sequence:'AA'}},second={id:'second',type:'edit',revision:2,userId:'peer',time:2,payload:{start:6,end:6,sequence:'CC'}};f.workRef.current={...workspace(),state:applyAction(loaded,first),events:[first],revision:1};await f.render();const ws=f.sockets[0];ws.message({type:'event',revision:2,event:first});assert.equal(f.workRef.current.revision,1);assert.equal(f.workRef.current.state.sequence,'AAACGT');assert.match(f.calls.at(-1)[1],/revision does not match/);const before=f.calls.length;ws.message({type:'event',revision:2,event:{...first,revision:2}});assert.equal(f.calls.length,before);assert.equal(f.workRef.current.events.length,1);ws.message({type:'event',revision:2,event:second});assert.equal(f.workRef.current.revision,2);assert.equal(f.workRef.current.state.sequence,'AAACGTCC');assert.deepEqual(f.workRef.current.events.map(event=>event.id),['first','second']);assert.equal(f.calls.some(call=>call[0]==='fetch'),false);}finally{await f.close();}
});

test('actual socket rejects missing or noncanonical event revision before apply or gap fetch',async()=>{
 const f=await fixture();try{await f.render();const ws=f.sockets[0];for(const event of [{id:'missing',type:'view',payload:{center:10}},{id:'mismatch',revision:3,type:'view',payload:{center:10}}])ws.message({type:'event',revision:1,event});assert.equal(f.calls.filter(call=>call[0]==='fail').length,2);assert.equal(f.calls.some(call=>call[0]==='accept'||call[0]==='fetch'),false);}finally{await f.close();}
});
