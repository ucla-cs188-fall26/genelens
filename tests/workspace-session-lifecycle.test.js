import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {useWorkspaceBootstrap,useWorkspaceSocket} from '../src/use-workspace-session-lifecycle.js';
import {initialState} from '../shared/model.js';

const workspace=(id='A')=>({id,revision:0,events:[],state:initialState()});
async function fixture({bootstrap=false,fetcher}={}){
 const keys=['WebSocket','location','fetch','IS_REACT_ACT_ENVIRONMENT'],saved=new Map(keys.map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const nativeSet=globalThis.setTimeout,nativeClear=globalThis.clearTimeout,sockets=[],timers=new Map(),calls=[];let next=0,props;
 class Socket{constructor(url){this.url=url;this.closed=0;sockets.push(this);}close(){this.closed++;this.onclose?.();}message(value){this.onmessage?.({data:JSON.stringify(value)});}}
 Object.assign(globalThis,{WebSocket:Socket,location:{protocol:'https:',host:'example.test'},IS_REACT_ACT_ENVIRONMENT:true,fetch:async(url,options)=>{calls.push(['fetch',url,options]);return {ok:true,json:async()=>fetcher?fetcher(url):url==='/api/organisms'?['human']:workspace()};}});
 globalThis.setTimeout=(fn,delay,...args)=>delay===1500?(timers.set(++next,fn),next):nativeSet(fn,delay,...args);
 globalThis.clearTimeout=id=>{if(timers.has(id))timers.delete(id);else nativeClear(id);};
 const work=workspace(),socket={current:null},workRef={current:work},followingRef={current:'peer'},viewRef={current:{center:5,span:10}};
 props={work,user:{id:'u'},socket,workRef,followingRef,viewRef,accept:value=>calls.push(['accept',value]),setOnline:value=>calls.push(['online',value]),setPeers:value=>calls.push(['peers',value]),setWork:value=>calls.push(['work',value]),setLocalBrowse:value=>calls.push(['browse',value]),setView:value=>calls.push(['view',value]),fail:value=>calls.push(['fail',value]),authController:{current:{bootstrap:()=>{calls.push(['bootstrap']);return {accepted:true};}}},retireAuthWorkspace:(handle,reason)=>{calls.push(['retire',reason]);return {handle};},finishAuthSession:(handle,context,alive)=>{calls.push(['finish',alive]);return Promise.resolve();},setOrganisms:value=>calls.push(['organisms',value])};
 function Harness(input){if(bootstrap)useWorkspaceBootstrap(input);else useWorkspaceSocket(input);return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
 return {calls,sockets,timers,socket,workRef,followingRef,viewRef,get props(){return props;},async render(change={}){props={...props,...change};await act(async()=>root.render(React.createElement(Harness,props)));},async close(){try{await act(async()=>root.unmount());}finally{globalThis.setTimeout=nativeSet;globalThis.clearTimeout=nativeClear;for(const [key,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}};
}

test('actual bootstrap mounts once, preserves initial callback capture and retires alive subscriber on cleanup',async()=>{
 const f=await fixture({bootstrap:true});let alive;try{await f.render();alive=f.calls.find(c=>c[0]==='finish')[1];assert.equal(alive(),true);assert.deepEqual(f.calls.filter(c=>['bootstrap','retire','organisms'].includes(c[0])).map(c=>c[0]),['bootstrap','retire','organisms']);await f.render({finishAuthSession(){throw Error('must not restart');},work:workspace('B')});assert.equal(f.calls.filter(c=>c[0]==='bootstrap').length,1);assert.equal(f.calls.filter(c=>c[0]==='fetch').length,1);}finally{await f.close();assert.equal(alive(),false);}
});

test('actual bootstrap cleanup suppresses late organism publication without cancelling canonical auth promise',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),f=await fixture({bootstrap:true,fetcher:()=>pending});await f.render();const alive=f.calls.find(c=>c[0]==='finish')[1];await f.close();release(['late']);await Promise.resolve();await Promise.resolve();await Promise.resolve();assert.equal(alive(),false);assert.equal(f.calls.some(c=>c[0]==='organisms'),false);
});

test('actual socket retains one canonical connection on same IDs and cleans/reconnects only original dependencies',async()=>{
 const f=await fixture();try{await f.render();const first=f.sockets[0];assert.equal(f.socket.current,first);assert.equal(first.url,'wss://example.test/socket?workspace=A');await f.render({work:{...f.props.work,revision:9},user:{id:'u',name:'renamed'},accept(){throw Error('new callback must not replace capture');}});assert.equal(f.sockets.length,1);first.message({type:'sync',workspace:{id:'captured'}});assert.deepEqual(f.calls.at(-1),['accept',{id:'captured'}]);first.onopen();assert.deepEqual(f.calls.at(-1),['online',true]);first.onclose();assert.equal(f.timers.size,1);const retry=[...f.timers.values()][0];f.timers.clear();retry();assert.equal(f.sockets.length,2);await f.render({user:{id:'other'}});assert.equal(f.sockets[1].closed,1);assert.equal(f.sockets.length,3);assert.equal(f.timers.size,0);assert.deepEqual(f.calls.at(-1),['peers',[]]);}finally{await f.close();assert.equal(f.sockets.at(-1).closed,1);assert.equal(f.timers.size,0);}
});

test('actual socket handles sync, presence, member updater and sequential follow view before revision gap fetch',async()=>{
 const f=await fixture();try{await f.render();const ws=f.sockets[0];ws.message({type:'sync',workspace:{id:'synced'}});assert.equal(f.calls.at(-1)[1].id,'synced');ws.message({type:'presence',peers:['peer']});assert.deepEqual(f.calls.at(-1),['peers',['peer']]);ws.message({type:'members',members:['member']});assert.deepEqual(f.calls.at(-1)[1]({id:'A'}),{id:'A',members:['member']});const event={id:'e1',type:'view',userId:'peer',time:123,payload:{center:20,span:40,untrusted:'omit'}};ws.message({type:'event',revision:1,event});const accepted=f.calls.find(c=>c[0]==='accept'&&c[1].revision===1)[1];assert.notEqual(accepted.events[0],event,'wire payload is parsed, not the caller object');assert.deepEqual(accepted.events,[event]);assert.equal(accepted.updatedAt,123);assert.deepEqual(f.viewRef.current,{center:20,span:40});await act(async()=>{ws.message({type:'event',revision:4,event});});assert.ok(f.calls.some(c=>c[0]==='fetch'&&c[1]==='/api/workspaces/A'));}finally{await f.close();}
});

test('actual socket stopped/current-work guards reject late messages and cleanup clears pending reconnect',async()=>{
 const f=await fixture();try{await f.render();const ws=f.sockets[0];f.workRef.current=workspace('B');const count=f.calls.length;ws.message({type:'presence',peers:['wrong']});assert.equal(f.calls.length,count);f.workRef.current=f.props.work;ws.onclose();assert.equal(f.timers.size,1);await f.render({work:null});assert.equal(f.timers.size,0);const after=f.calls.length;ws.message({type:'sync',workspace:{id:'late'}});assert.equal(f.calls.length,after);}finally{await f.close();}
});

test('App preserves bootstrap then socket registration before viewport and canonical shared refs',async()=>{
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/use-workspace-session-lifecycle.js',import.meta.url),'utf8');const auth=app.indexOf('=createWorkspaceAuthTransitions('),boot=app.indexOf('  useWorkspaceBootstrap('),socket=app.indexOf('  useWorkspaceSocket('),viewport=app.indexOf('  useReferenceViewport(');assert.ok(auth<boot&&boot<socket&&socket<viewport);assert.match(source,/\}, \[\]\)/);assert.match(source,/\[work\?\.id, user\?\.id\]/);assert.match(app,/socket = useRef\(null\)/);assert.doesNotMatch(source,/useRef|useState|useMemo|createAuthSessionController/);assert.doesNotMatch(app,/new WebSocket\(/);
});
