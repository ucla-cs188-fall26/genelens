import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installWorkspaceSocket} from '../server/workspace-socket.js';
import {createWorkspaceDurableReads} from '../server/workspace-durable-reads.js';
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return {promise,resolve};};
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Harness deadline')),2000);})]);}finally{clearTimeout(timer);}}
function fixture({isStopping=()=>false,ownedNotice=false,forbidSerialization=false}={}){
 const server=new EventEmitter(),socket=Object.assign(new EventEmitter(),{readable:true,writable:true,destroyed:false,destroy(){this.destroyed=true;this.emit('close');},end(){this.destroy();}}),peers=new Map(),entered=deferred();let callback,auth={token:'t',userId:'u'},descriptor={memberIds:['u'],sequenceLength:4},hold=null;
 const work={id:'A',members:['u']},database={workspaces:{A:work}};
 const service=createWorkspaceDurableReads({session:()=>auth,getDatabase:()=>database,getDescriptor:()=>descriptor,listDescriptors:()=>[descriptor],readWorkspace:async()=>{entered.resolve();if(hold)await hold.promise;return {status:'ready',descriptor,workspace:{...work,state:{sequence:'ACGT'}}};},data:value=>forbidSerialization?{...value,toJSON(){throw Error('Owned notice must not serialize the scientific workspace');}}:value});
 installWorkspaceSocket(server,{isStopping,wss:{handleUpgrade(_req,_socket,_head,fn){callback=fn;}},session:()=>auth,getDatabase:()=>database,getDescriptor:()=>descriptor,durableReads:service,allowedOrigin:()=>true,peers,broadcast:()=>{},presence:()=>[],randomUUID:()=> 'peer'});
 const req={url:'/socket?workspace=A'+(ownedNotice?'&source=owned-get':''),headers:{}},invoke=()=>server.listeners('upgrade')[0](req,socket,Buffer.alloc(0));
 return {socket,peers,entered,invoke,get callback(){return callback;},shift(kind){if(kind==='auth')auth={token:'replacement',userId:'u'};if(kind==='descriptor')descriptor={...descriptor};if(kind==='membership')work.members=[];},hold(){hold=deferred();return hold;}};
}

for(const kind of ['auth','descriptor','membership'])test(`deferred upgrade callback rechecks ${kind} before installing peer`,{timeout:5000},async()=>{
 const f=fixture();try{
  await bounded(f.invoke());assert.equal(typeof f.callback,'function');assert.equal(f.peers.size,0);assert.equal(f.socket.listenerCount('error'),1);
  f.shift(kind);let terminated=0;const ws={terminate(){terminated++;f.socket.destroy();},on(){assert.fail('No accepted ws listeners for obsolete ownership');},send(){assert.fail('No stale sync');}};
  f.callback(ws);assert.equal(terminated,1);assert.equal(f.peers.size,0);assert.equal(f.socket.listenerCount('error'),0);assert.equal(f.socket.listenerCount('close'),0);
 }finally{f.socket.destroy();}
});

test('authenticated owned-notice handshake sends no scientific graph while legacy sync stays complete',{timeout:5000},async()=>{
 for(const ownedNotice of [false,true]){const f=fixture({ownedNotice,forbidSerialization:ownedNotice}),messages=[],ws=new EventEmitter();ws.send=value=>messages.push(JSON.parse(value));ws.terminate=()=>assert.fail('Authorized current peer must not terminate');
  try{await bounded(f.invoke());f.callback(ws);assert.equal(f.peers.size,1);assert.equal([...f.peers.values()][0].userId,'u');if(ownedNotice)assert.deepEqual(messages,[{type:'sync',workspaceId:'A'}]);else{assert.equal(messages[0].type,'sync');assert.equal(messages[0].workspace.id,'A');assert.equal(messages[0].workspace.state.sequence,'ACGT');}}
  finally{ws.emit('close');f.socket.destroy();}
 }
});

test('shutdown refuses upgrade before any cold read',{timeout:5000},async()=>{
 const f=fixture({isStopping:()=>true});await bounded(f.invoke());assert.equal(f.socket.destroyed,true);assert.equal(f.callback,undefined);assert.equal(f.peers.size,0);
});
test('shutdown after held cold read destroys raw socket without upgrading',{timeout:5000},async()=>{
 let stopping=false;const f=fixture({isStopping:()=>stopping}),hold=f.hold(),request=f.invoke();request.catch(()=>{});
 try{await bounded(f.entered.promise);stopping=true;hold.resolve();await bounded(request);assert.equal(f.socket.destroyed,true);assert.equal(f.callback,undefined);assert.equal(f.peers.size,0);}
 finally{hold.resolve();await bounded(request);f.socket.destroy();}
});
test('shutdown between handleUpgrade and callback installs no peer',{timeout:5000},async()=>{
 let stopping=false;const f=fixture({isStopping:()=>stopping});try{await bounded(f.invoke());stopping=true;let terminated=0;f.callback({terminate(){terminated++;f.socket.destroy();},on(){assert.fail('No stopped peer listeners');},send(){assert.fail('No stopped sync');}});assert.equal(terminated,1);assert.equal(f.peers.size,0);}finally{f.socket.destroy();}
});

test('raw error during cold observation aborts handshake and removes temporary listeners without peer',{timeout:5000},async()=>{
 const f=fixture(),hold=f.hold(),request=f.invoke();request.catch(()=>{});
 try{await bounded(f.entered.promise);f.socket.emit('error',Error('raw transport failure'));assert.equal(f.socket.destroyed,true);assert.equal(f.peers.size,0);}
 finally{hold.resolve();await bounded(request);f.socket.destroy();}
 assert.equal(f.callback,undefined);assert.equal(f.socket.listenerCount('error'),0);assert.equal(f.socket.listenerCount('close'),0);
});
