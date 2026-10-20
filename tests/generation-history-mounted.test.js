import test from 'node:test';
import assert from 'node:assert/strict';
import {mountedProviderUI,text} from './helpers/provider-ui-mounted.js';
import {generationHistoryFixture} from './helpers/generation-history-fixture.js';

async function panel(f,run){
 const previous={storage:globalThis.localStorage,window:globalThis.window,navigator:Object.getOwnPropertyDescriptor(globalThis,'navigator')},tails=new Map();let lockCalls=0;
 // Controlled Web Locks fixture, not a bypass of the browser requirement: each
 // named exclusive operation waits for its predecessor, including rejection.
 const locks={request(name,callback){lockCalls++;const prior=tails.get(name)||Promise.resolve(),pending=prior.catch(()=>{}).then(()=>callback({name,mode:'exclusive'}));tails.set(name,pending);return pending.finally(()=>{if(tails.get(name)===pending)tails.delete(name);});}};
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks}});globalThis.localStorage=f.storage;globalThis.window=new EventTarget();
 const errors=[],exports=[],current={...f.original,chrom:'current-B',sequence:'TTTTTTTT',reference:'TTTTTTTT'},models=[{id:f.input.modelId,status:'complete',createdAt:1,metrics:{steps:1}}];
 try{await mountedProviderUI('TrainingPanel.jsx',{userId:f.identity.userId,work:{id:f.identity.workspaceId,state:current},onError:message=>errors.push(message),onCreate(){assert.fail('Inspection must not create a DNA workspace');}},{api:f.request,download:(name,data)=>exports.push({name,data}),useWorkspaceJobs:()=>({models,computations:[]}),workspaceJobs:{ensure(){},async refresh(){}}},async mounted=>{
  // Let the real mount reconciliation/model-choice commit settle before an
  // explicit inspection. It remains exercised, not replaced by a no-op mock.
  await mounted.act(async()=>{await Promise.resolve();await Promise.allSettled([...tails.values()]);});
  await run({...mounted,errors,exports,current,lockCalls:()=>lockCalls});
 });}
 finally{await Promise.allSettled([...tails.values()]);if(previous.storage===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous.storage;if(previous.window===undefined)delete globalThis.window;else globalThis.window=previous.window;if(previous.navigator)Object.defineProperty(globalThis,'navigator',previous.navigator);else delete globalThis.navigator;}
}
test('actual generation history callback restores verified unarchived original, then missing source becomes separate ledger-only export without candidate controls',async()=>{
 const f=await generationHistoryFixture();await panel(f,async m=>{
  const history=()=>m.find(node=>node.props.action==='generation'&&typeof node.props.onRestore==='function');
  await m.act(async()=>history().props.onRestore(f.snapshot,{runId:f.snapshot.id}));
  const output=m.find(node=>node.type==='pre'&&node.props.className==='sequence-result');assert.ok(output,text(m.state.tree).replace(/\s+/g,' ').slice(-1200));assert.equal(text(output),'TTAACC');assert.ok(m.lockCalls()>0,'Actual acknowledgement must use the controlled exclusive Web Lock');
  const proposalExport=m.find(node=>node.type==='button'&&text(node)==='Export proposal and run inputs');proposalExport.props.onClick();const original=JSON.parse(m.exports[0].data);assert.equal(original.manifest.source.contig,'original-A');assert.equal(original.manifest.source.sequence,f.original.sequence);assert.notEqual(original.manifest.source.sequence,m.current.sequence);
  const [key]=f.entries.keys();f.entries.set(key,'UNREADABLE ORIGINAL');
  await m.act(async()=>history().props.onRestore(f.snapshot,{runId:f.snapshot.id}));
  const ledger=m.find(node=>node.props['aria-label']==='Generation ledger inspection without client source');assert.ok(ledger);assert.match(text(ledger),/Original client source and coordinate provenance are unavailable/);
  assert.equal(m.find(node=>node.type==='pre'&&node.props.className==='sequence-result'),undefined);assert.equal(m.find(node=>node.type==='button'&&text(node).includes('Open candidate in genome workspace')),undefined);
  const exportLedger=m.find(node=>node.type==='button'&&text(node)==='Export original generation ledger without client source');exportLedger.props.onClick();assert.deepEqual(JSON.parse(m.exports.at(-1).data),f.snapshot);assert.equal(f.storage.getItem(key),'UNREADABLE ORIGINAL');
  let pending;await m.act(async()=>{pending=history().props.onRestore(f.snapshot,{runId:f.snapshot.id});});await m.render({userId:'different-actor'});await m.act(async()=>pending);assert.equal(m.find(node=>node.props['aria-label']==='Generation ledger inspection without client source'),undefined,'Old account inspection cannot publish into another actor context');
  await m.render({readOnly:true});assert.equal(m.find(node=>node.props['aria-label']==='Generation ledger inspection without client source'),undefined);assert.deepEqual(m.errors,[]);
 });
});
test('actual prepared inspection reports local state without GET or POST and failed/cancelled history retains original errors',async()=>{
 const f=await generationHistoryFixture(),[key]=f.entries.keys(),value=JSON.parse(f.storage.getItem(key));value.records[0].status='prepared';f.storage.setItem(key,JSON.stringify(value));
 await panel(f,async m=>{
  const button=m.find(node=>node.type==='button'&&text(node)==='Inspect original generation status');assert.ok(button);const calls=f.calls.length;
  await m.act(async()=>button.props.onClick());assert.equal(f.calls.length,calls);assert.match(text(m.state.tree),/Prepared locally; this request has not been marked dispatched/);assert.deepEqual(m.errors,[]);
 });
 for(const status of ['failed','cancelled']){const entry=await generationHistoryFixture(status);await panel(entry,async m=>{
  const history=m.find(node=>node.props.action==='generation'&&typeof node.props.onRestore==='function');await m.act(async()=>history.props.onRestore(entry.snapshot,{runId:entry.snapshot.id}));
  assert.ok(text(m.state.tree).includes('Original '+status));const exportResult=m.find(node=>node.type==='button'&&text(node)==='Export proposal and run inputs');exportResult.props.onClick();assert.equal(JSON.parse(m.exports[0].data).manifest.status,status);assert.equal(m.find(node=>node.type==='button'&&text(node).includes('Open candidate in genome workspace')).props.disabled,true);assert.deepEqual(m.errors,[]);
 });}
});
