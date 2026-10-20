import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startWorkspacePeerHeartbeat} from '../server/workspace-peer-heartbeat.js';
function fixture(){let db={sessions:{}},time=200000,tick,delay,unrefs=0;const peers=new Map(),rates=new Map(),handle={unref(){unrefs++;}},calls=[];const returned=startWorkspacePeerHeartbeat({peers,rates,getDatabase:()=>db,now:()=>time,schedule:(callback,ms)=>{tick=callback;delay=ms;return handle;}});return {peers,rates,calls,handle,returned,tick:()=>tick(),get delay(){return delay;},get unrefs(){return unrefs;},setDB:value=>db=value,setTime:value=>time=value,peer(id,alive=true){const p={token:id,alive,socket:{terminate:()=>calls.push(['terminate',id]),ping:()=>calls.push(['ping',id,p.alive])}};peers.set(id,p);return p;}};}
test('exact20s schedule is unrefed once and returns canonical timer without changing lifecycle',()=>{
 const f=fixture();assert.equal(f.delay,20000);assert.equal(f.unrefs,1);assert.equal(f.returned,f.handle);assert.deepEqual(f.calls,[]);
});
test('missing expired and dead peers terminate; live peer clears alive before ping and exact expiry remains valid',()=>{
 const f=fixture();f.setDB({sessions:{expired:{expires:199999},dead:{expires:300000},live:{expires:300000},boundary:{expires:200000}}});f.peer('missing');f.peer('expired');f.peer('dead',false);f.peer('live');f.peer('boundary');f.tick();assert.deepEqual(f.calls,[['terminate','missing'],['terminate','expired'],['terminate','dead'],['ping','live',false],['ping','boundary',false]]);assert.equal(f.peers.size,5,'socket lifecycle still owns peer removal');
});
test('later ticks read replacement database/session and current canonical peer collection',()=>{
 const f=fixture(),peer=f.peer('u');f.setDB({sessions:{u:{expires:300000}}});f.tick();peer.alive=true;f.setDB({sessions:{}});f.tick();assert.deepEqual(f.calls,[['ping','u',false],['terminate','u']]);f.peers.delete('u');f.tick();assert.equal(f.calls.length,2);
});
test('rate sweep keeps exact120s boundary, deletes only older keys and follows peer checks',()=>{
 const f=fixture();f.peer('missing');f.rates.set('older',{time:79999});f.rates.set('boundary',{time:80000});f.rates.set('recent',{time:80001});f.tick();assert.deepEqual(f.calls,[['terminate','missing']]);assert.deepEqual([...f.rates.keys()],['boundary','recent']);f.setTime(200001);f.tick();assert.deepEqual([...f.rates.keys()],['recent']);
});
test('original socket exceptions propagate and do not silently continue rate cleanup',()=>{
 const f=fixture(),error=Error('socket error');const peer=f.peer('missing');peer.socket.terminate=()=>{throw error;};f.rates.set('old',{time:0});assert.throws(()=>f.tick(),value=>value===error);assert.equal(f.rates.has('old'),true);
});
test('server keeps heartbeat registration after socket installer and before static/error/shutdown owners',async()=>{
 const source=await readFile(new URL('../server/index.js',import.meta.url),'utf8'),socket=source.indexOf('installWorkspaceSocket(server,'),heartbeat=source.indexOf('const heartbeat=startWorkspacePeerHeartbeat('),notFound=source.indexOf('app.use(apiNotFound)'),shutdown=source.indexOf('for (const sig of');assert.ok(socket>=0&&socket<heartbeat&&heartbeat<notFound&&notFound<shutdown);assert.match(source,/getDatabase:\(\)=>db,now:\(\)=>Date\.now\(\),schedule:setInterval/);assert.match(source.slice(shutdown),/process.on\(sig, shutdown.start\)/);assert.match(source,/createServerShutdown\(\{server,peers,save,stopWorkers:stopAllPythonAndWait,clearHeartbeat:\(\)=>clearInterval\(heartbeat\)/);
});
