import test from 'node:test';
import assert from 'node:assert/strict';
import {preservedConflictCommands} from './helpers/preserved-conflict-commands.js';
const prepare=(commands,f,current=()=>true)=>commands.preparePreservedConflict(f.conflict,{isReviewCurrent:current});

test('original conflict preparation is readonly and Confirm retains raw canonical payload with normalized preview',()=>preservedConflictCommands(async f=>{
 f.conflict.payload.sequence='t t\n';const commands=f.commands(),before=f.workRef.current.state.sequence,review=prepare(commands,f);assert.equal(review.prepared,true);assert.deepEqual(f.calls,[]);assert.deepEqual(f.accepted,[]);assert.deepEqual(f.failures,[]);assert.equal(f.workRef.current.state.sequence,before);assert.equal(review.preview.removed,'CCG');assert.equal(review.preview.inserted,'TT');assert.deepEqual(review.preview.target.absolute,{start:1002,end:1005});assert.equal(review.preview.beforeLength,12);assert.equal(review.preview.afterLength,11);assert.equal(review.preview.payload.sequence,'t t\n');assert.equal(review.preview.conflict.operationId,'original-edit');assert.ok(Object.isFrozen(review.receipt));assert.ok(Object.isFrozen(review.preview.payload));
 const result=await commands.applyPreparedConflict(review.receipt);assert.equal(result.issued,true);assert.deepEqual(f.calls,[{url:'/api/workspaces/A/conflicts/conflict/resolve',body:{revision:1,resolution:'apply-reviewed',payload:{start:2,end:5,sequence:'t t\n'}}}]);assert.equal(f.accepted.length,1);
}));

test('cloned forged JSON and foreign actor/workspace receipts never become original conflict capabilities',()=>preservedConflictCommands(async f=>{
 const commands=f.commands(),review=prepare(commands,f);for(const receipt of [{},{...review.receipt},JSON.parse(JSON.stringify(review.receipt))])assert.equal((await commands.applyPreparedConflict(receipt)).issued,false);assert.equal((await f.commands({user:{id:'other'}}).applyPreparedConflict(review.receipt)).issued,false);assert.equal((await f.commands({work:{...f.workRef.current,id:'B'}}).applyPreparedConflict(review.receipt)).issued,false);assert.deepEqual(f.calls,[]);await commands.applyPreparedConflict(review.receipt);assert.equal(f.calls.length,1);
}));

test('confirmation needs actual current UI commit and denied original receipt cannot revive',()=>preservedConflictCommands(async f=>{
 let committed=false;const current=phase=>phase==='prepare'||committed,commands=f.commands(),review=prepare(commands,f,current);assert.equal(review.prepared,true);assert.equal((await commands.applyPreparedConflict(review.receipt)).issued,false);committed=true;await commands.applyPreparedConflict(review.receipt);assert.deepEqual(f.calls,[]);const fresh=prepare(commands,f,current);await commands.applyPreparedConflict(fresh.receipt);assert.equal(f.calls.length,1);
}));

for(const target of ['pending','unconfirmed','disjoint'])test(target+' current target cannot prepare a conflict capability',()=>preservedConflictCommands(async f=>{
 if(target==='disjoint')f.canonical({id:'disjoint',type:'selection',payload:{kind:'interval-set',intervals:[{start:2,end:4},{start:7,end:9}],strand:'+'}});else{const ticket=f.selectionIntent.beginSelection(f.exactSelectionScope,'interval-set','pending');if(target==='unconfirmed')f.selectionIntent.settleSelection(ticket,'unconfirmed');}
 const result=prepare(f.commands(),f);assert.equal(result.prepared,false);assert.match(result.reason,target==='pending'?/Wait/:target==='unconfirmed'?/unconfirmed/:/contiguous/);assert.deepEqual(f.calls,[]);
}));

for(const change of ['modal','actor','history','generation','local-ABA','head','prefix'])test(change+' retires the original prepared application before issue',()=>preservedConflictCommands(async f=>{
 const commands=f.commands(),review=prepare(commands,f);assert.equal(review.prepared,true);
 if(change==='modal'){f.modal.intent();f.modal.intent();}if(change==='actor')f.statusIdentity.current={workspaceId:'A',userId:'other'};if(change==='history')f.history.current={historyIndex:0};if(change==='generation')f.loadGeneration.current++;if(change==='local-ABA'){const set=f.selectionIntent.wrap(()=>{});set('different');set('same');}if(change==='head')f.canonical({id:'neutral-view',type:'view',payload:{center:1006}});if(change==='prefix')f.workRef.current={...f.workRef.current,events:[{...f.workRef.current.events[0],id:'foreign-prefix'}]};
 const result=await commands.applyPreparedConflict(review.receipt);assert.equal(result.issued,false);assert.deepEqual(f.calls,[]);
}));

test('reentrant narrowing reader cannot introduce pending target during prepare or changed head during Confirm',()=>preservedConflictCommands(async f=>{
 const commands=f.commands();let phase='prepare',changed=false;const current=at=>{if(at===phase&&!changed){changed=true;if(at==='prepare')f.selectionIntent.beginSelection(f.exactSelectionScope,'contiguous','reentrant');else f.canonical({id:'changed-head',type:'view',payload:{span:100}});}return true;};const denied=prepare(commands,f,current);assert.equal(denied.prepared,false);assert.deepEqual(f.calls,[]);
 const pending=f.selectionIntent.getSelectionSnapshot(f.exactSelectionScope)[0];f.selectionIntent.settleSelection(pending.ticket,'never-issued');phase='confirm';changed=false;const freshCommands=f.commands(),review=prepare(freshCommands,f,current);assert.equal(review.prepared,true);assert.equal((await freshCommands.applyPreparedConflict(review.receipt)).issued,false);assert.deepEqual(f.calls,[]);
}));

test('one held confirmation keeps exact original flight and issued ACK after local target retirement',()=>preservedConflictCommands(async f=>{
 let release;f.wait=new Promise(resolve=>{release=resolve;});const commands=f.commands(),review=prepare(commands,f),first=commands.applyPreparedConflict(review.receipt);await Promise.resolve();assert.equal(f.calls.length,1);const second=commands.applyPreparedConflict(review.receipt);assert.ok(first===second);f.selectionIntent.invalidate();release();const result=await first;assert.equal(result.issued,true);assert.equal(f.calls.length,1);assert.equal(f.accepted.length,1);
}));

test('missing partial source context invalid DNA and malformed range fail before preparation effects',()=>preservedConflictCommands(async f=>{
 for(const options of [{selectionIntent:undefined},{exactSelectionScope:undefined},{captureModalSession:undefined},{isCurrentModalSession:undefined}])assert.equal(prepare(f.commands(options),f).prepared,false);
 f.conflict.payload.sequence='Z';assert.equal(prepare(f.commands(),f).prepared,false);f.conflict.payload.sequence='TT';assert.equal(prepare(f.commands({range:{start:'2',end:5}}),f).prepared,false);assert.deepEqual(f.calls,[]);
}));


test('same-head immutable workspace clone preserves exact original proposal comparison without adopting a new target',()=>preservedConflictCommands(async f=>{
 const commands=f.commands(),review=prepare(commands,f);assert.equal(review.prepared,true);f.workRef.current=structuredClone(f.workRef.current);const latest=f.commands();const result=await latest.applyPreparedConflict(review.receipt);assert.equal(result.issued,true,'same immutable current head/source/modal/target is still the original review');assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].body.payload,{start:2,end:5,sequence:'TT'});
}));


test('reentry at each observed interaction-reader boundary cannot issue after a new pending target',async()=>{
 let reachedUnusedBoundary=false;
 for(let boundary=1;boundary<=12;boundary++){
  await preservedConflictCommands(async f=>{let confirming=false,reads=0,changed=false,beforeIssue=false;const commands=f.commands({isCurrentInteraction:()=>{if(confirming&&++reads===boundary){changed=true;beforeIssue=f.calls.length===0;f.selectionIntent.beginSelection(f.exactSelectionScope,'contiguous','new-pending');}return true;}}),review=prepare(commands,f);assert.equal(review.prepared,true);confirming=true;await commands.applyPreparedConflict(review.receipt);if(changed&&beforeIssue)assert.equal(f.calls.length,0,'new pending target introduced before transport must deny issue');else{assert.equal(f.calls.length,1,'current positive or already issued operation keeps original delivery');if(!changed)reachedUnusedBoundary=true;}});
  if(reachedUnusedBoundary)break;
 }
 assert.equal(reachedUnusedBoundary,true);
});
