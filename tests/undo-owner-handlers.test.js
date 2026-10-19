import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8'),start=source.indexOf('  async function undo('),end=source.indexOf('  function previewRestore(',start);assert.ok(start>=0&&end>start);const body=source.slice(start,end);
function fixture(){
 const calls=[],pending=[],env={historyIndex:null,readOnlyProject:false,user:{id:'u'},work:{id:'A'},workRef:{current:{id:'A',owner:'u',roles:{}}},statusIdentity:{current:{userId:'u'}},loadGeneration:{current:4},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},queue:{current:Promise.resolve()},api:(...args)=>new Promise((resolve,reject)=>pending.push({args,resolve,reject}))};
 for(const name of ['accept','setNotice','fail'])env[name]=(...args)=>calls.push([name,...args]);
 const undo=Function('env',`with(env){${body};return undo;}`)(env);return {env,calls,pending,undo};
}
test('actual current Undo and Redo preserve endpoint and durable response acceptance',async()=>{
 for(const redo of [false,true]){const f=fixture(),p=f.undo(redo);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.pending[0].args,['/workspaces/A/undo',{redo}]);f.pending[0].resolve({workspace:{id:'A',revision:5}});await p;assert.deepEqual(f.calls[0],['accept',{id:'A',revision:5}]);assert.match(f.calls[1][1],redo?/redone/:/undone/);}
});
test('actual queued Undo skips dispatch after newer workspace/account/navigation intent',async()=>{
 for(const mode of ['workspace','account','navigation']){const f=fixture();let release;f.env.queue.current=new Promise(resolve=>{release=resolve;});const p=f.undo();if(mode==='workspace')f.env.workRef.current={id:'B',owner:'u'};if(mode==='account')f.env.statusIdentity.current.userId='new';if(mode==='navigation')f.env.loadGeneration.current++;release();await p;assert.equal(f.pending.length,0);assert.deepEqual(f.calls,[]);}
});
test('actual issued Undo cannot take over newer UI on success or conflict workspace response',async()=>{
 for(const outcome of ['success','conflict'])for(const mode of ['workspace','account','navigation','history']){
  const f=fixture(),p=f.undo();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.pending.length,1);
  if(mode==='workspace')f.env.workRef.current={id:'B',owner:'u'};if(mode==='account')f.env.statusIdentity.current.userId='new';if(mode==='navigation')f.env.loadGeneration.current++;if(mode==='history')f.env.committedDraftAcceptance.current.historyIndex=2;
  if(outcome==='success')f.pending[0].resolve({workspace:{id:'A',revision:5}});else f.pending[0].reject(Object.assign(Error('undo conflict'),{workspace:{id:'A',revision:5}}));await p;assert.deepEqual(f.calls,[],`${mode}/${outcome}`);
 }
});
test('actual Undo rejects replay/read-only and rechecks revoked permission after queue wait',async()=>{
 for(const patch of [{historyIndex:2},{readOnlyProject:true}]){const f=fixture();Object.assign(f.env,patch);await f.undo();assert.equal(f.pending.length,0);assert.equal(f.calls[0][0],'setNotice');}
 const f=fixture();let release;f.env.queue.current=new Promise(resolve=>{release=resolve;});const p=f.undo();f.env.workRef.current={id:'A',owner:'other',roles:{u:'viewer'}};release();await p;assert.equal(f.pending.length,0);assert.deepEqual(f.calls,[]);
});
