import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installGenomeReferenceRoutes} from '../server/genome-reference-routes.js';
import {createWorkspaceRequestAccess} from '../server/workspace-request-access.js';
function fixture(){
 const token='a'.repeat(64),db={users:{canonical:{id:'canonical'}},sessions:{[token]:{userId:'canonical',expires:Date.now()+100000}}},routes=new Map(),calls=[],pending=[];
 const {session}=createWorkspaceRequestAccess({getDatabase:()=>db});
 installGenomeReferenceRoutes({get:(path,handler)=>routes.set(path,handler)},{session,region:async(input,demand)=>{calls.push({input,demand});return new Promise(resolve=>pending.push(resolve));}});
 function invoke({cookie='',query={}}={}){const req=Object.assign(new EventEmitter(),{headers:{cookie},query:{genome:'hg38',chrom:'chr1',start:'0',end:'4',tracks:'false',...query},params:{}}),res=Object.assign(new EventEmitter(),{writes:[],json(value){this.writes.push(value);this.emit('finish');}});return {req,res,done:routes.get('/api/region')(req,res)};}
 return {token,db,calls,pending,invoke};
}
test('reference routes derive provider principal from canonical session, never spoofed query/account headers',async()=>{
 const f=fixture(),read=f.invoke({cookie:'biolens='+f.token,query:{principal:'spoof',account:'spoof',priority:'100000',kind:'prefetch'}});assert.equal(f.calls.length,1);assert.equal(f.calls[0].demand?.principal,'account:canonical');assert.equal(f.calls[0].demand.kind,'foreground');assert.equal(JSON.stringify(f.calls[0].demand).includes(f.token),false);f.pending[0]({ok:true});await read.done;assert.deepEqual(read.res.writes,[{ok:true}]);assert.equal(read.req.listenerCount('aborted'),0);assert.equal(read.res.listenerCount('close'),0);
});
test('expired and anonymous reads share one anonymous pool; finite sequence purposes cannot carry arbitrary priorities',async()=>{
 const f=fixture();f.db.sessions[f.token].expires=0;
 for(const [purpose,kind]of [['visible-sequence','foreground'],['motif-halo','background'],['transcript-flank','background'],['prefetch','prefetch']]){const read=f.invoke({cookie:'biolens='+f.token,query:{purpose,principal:'account:injected'}}),call=f.calls.at(-1);assert.equal(call.demand?.principal,'anonymous');assert.equal(call.demand.kind,kind);f.pending.at(-1)({ok:true});await read.done;}
 await assert.rejects(f.invoke({query:{purpose:'priority:999'}}).done,error=>error.status===400);assert.equal(f.calls.length,4);
});
test('response disconnect retires only that route demand and late results cannot write to a closed response',async()=>{
 const f=fixture(),a=f.invoke(),b=f.invoke();assert.ok(f.calls[0].demand?.signal instanceof AbortSignal);assert.notEqual(f.calls[0].demand.signal,f.calls[1].demand.signal);a.res.emit('close');assert.equal(f.calls[0].demand.signal.aborted,true);assert.equal(f.calls[1].demand.signal.aborted,false);f.pending[0]({late:true});f.pending[1]({current:true});await Promise.all([a.done,b.done]);assert.deepEqual(a.res.writes,[]);assert.deepEqual(b.res.writes,[{current:true}]);assert.equal(a.res.listenerCount('close'),0);assert.equal(b.res.listenerCount('close'),0);
});
