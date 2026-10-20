import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8');
const start=source.indexOf('  async function resolvePreservedConflict('),end=source.indexOf('  async function saveNamedVersion(',start);
assert.ok(start>=0&&end>start);
function fixture(){
  const conflict={id:'shared-conflict-id',status:'open',payload:{start:1,end:3,sequence:'TT'}};
  const work={id:'A',owner:'u',revision:7,conflicts:[conflict],state:{sequence:'ACGT'}};
  const calls=[],pending=[],env={work,user:{id:'u'},workRef:{current:work},statusIdentity:{current:{userId:'u',workspaceId:'A'}},historyIndex:null,committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},isCurrentInteraction:()=>true,range:{start:2,end:4}};
  env.api=(...args)=>{calls.push(['api',...args]);return new Promise((resolve,reject)=>pending.push({resolve,reject}));};
  env.accept=workspace=>calls.push(['accept',workspace]);env.fail=message=>calls.push(['fail',message]);
  const resolve=new Function('env',`with(env){${source.slice(start,end)};return resolvePreservedConflict;}`)(env);
  return {env,calls,pending,conflict,resolve};
}

test('actual proposal resolution uses captured workspace, reviewed revision/interval and canonical conflict',async()=>{
  const f=fixture(),promise=f.resolve({...f.conflict,payload:{sequence:'forged stale value'}},'apply-reviewed');
  assert.deepEqual(f.calls,[['api','/workspaces/A/conflicts/shared-conflict-id/resolve',{revision:7,resolution:'apply-reviewed',payload:{start:2,end:4,sequence:'TT'}}]]);
  const result={...f.env.work,revision:8};f.pending[0].resolve({workspace:result});await promise;
  assert.deepEqual(f.calls.at(-1),['accept',result]);
});

test('actual resolution rejects wrong owner, replay, permission, preview, changed head and closed conflict before HTTP',async()=>{
  for(const mode of ['workspace','account','replay','committed-replay','viewer','preview','head','closed']){
    const f=fixture();
    if(mode==='workspace')f.env.workRef.current={...f.env.work,id:'B'};
    if(mode==='account')f.env.statusIdentity.current.userId='other';
    if(mode==='replay')f.env.historyIndex=2;
    if(mode==='committed-replay')f.env.committedDraftAcceptance.current.historyIndex=2;
    if(mode==='viewer')f.env.workRef.current={...f.env.work,owner:'owner',roles:{u:'viewer'}};
    if(mode==='preview')f.env.navigationPreviewRef.current={pending:true};
    if(mode==='head')f.env.workRef.current={...f.env.work,revision:8};
    if(mode==='closed')f.env.workRef.current={...f.env.work,conflicts:[{...f.conflict,status:'resolved'}]};
    await f.resolve(f.conflict,'apply-reviewed');assert.equal(f.pending.length,0,mode);assert.equal(f.calls.some(([name])=>name==='accept'),false,mode);
  }
});

test('old successful conflict response cannot take over a new workspace or account',async()=>{
  for(const mode of ['workspace','account']){
    const f=fixture(),promise=f.resolve(f.conflict,'keep-current');assert.equal(f.pending.length,1);
    if(mode==='workspace')f.env.workRef.current={...f.env.work,id:'B'};else f.env.statusIdentity.current.userId='other';
    const before=f.calls.length;f.pending[0].resolve({workspace:{...f.env.work,revision:8}});await promise;assert.equal(f.calls.length,before,mode);
  }
});

test('old conflict error cannot accept its workspace or announce an error on the new owner',async()=>{
  const f=fixture(),promise=f.resolve(f.conflict,'apply-reviewed');f.env.workRef.current={...f.env.work,id:'B'};
  const before=f.calls.length;f.pending[0].reject(Object.assign(Error('old conflict'),{workspace:{...f.env.work,revision:8}}));await promise;
  assert.equal(f.calls.length,before);
});

test('current conflict rejection retains canonical workspace reconciliation and explanation',async()=>{
  const f=fixture(),promise=f.resolve(f.conflict,'keep-current'),updated={...f.env.work,revision:8};
  f.pending[0].reject(Object.assign(Error('Review the updated project'),{workspace:updated}));await promise;
  assert.deepEqual(f.calls.slice(1),[['accept',updated],['fail','Review the updated project']]);
});

test('current owner never accepts a mismatched response workspace',async()=>{
  const f=fixture(),promise=f.resolve(f.conflict,'keep-current');f.pending[0].resolve({workspace:{...f.env.work,id:'B'}});await promise;
  assert.equal(f.calls.some(([name])=>name==='accept'),false);
});

test('actual extracted conflict handler refuses a retired committed lifetime before dispatch and after rejection',async()=>{
  const old=fixture();old.env.isCurrentInteraction=()=>false;await old.resolve(old.conflict,'keep-current');assert.deepEqual(old.calls,[]);
  const held=fixture(),promise=held.resolve(held.conflict,'keep-current');assert.equal(held.pending.length,1);
  held.env.isCurrentInteraction=()=>false;const before=held.calls.length;
  held.pending[0].reject(Object.assign(Error('retired context'),{workspace:{...held.env.work,revision:8}}));await promise;
  assert.equal(held.calls.length,before);
});
