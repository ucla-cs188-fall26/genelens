import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {initialState,applyAction} from '../shared/model.js';

async function fixture(run){
 const initial=initialState(),load={id:'load',type:'load',userId:'actor',revision:1,payload:{genome:'custom',chrom:'SIMULATED',start:1000,sequence:'AACCGGTTAACC',source:'SIMULATED'}},conflict={id:'conflict',status:'open',parentRevision:0,payload:{start:0,end:1,sequence:'TT'}},workRef={current:{id:'A',owner:'actor',initial,state:applyAction(initial,load),events:[load],revision:1,conflicts:[conflict]}},intent=createSelectionIntent(),scope={},session={},calls=[],failures=[];let range={start:2,end:5};
 const create=()=>createWorkspaceRevisionCommands({work:workRef.current,user:{id:'actor'},state:workRef.current.state,range,historyIndex:null,readOnlyProject:false,bookmarkNameIntent:{current:0},workRef,statusIdentity:{current:{workspaceId:'A',userId:'actor'}},loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},captureModalSession:()=>session,isCurrentModalSession:value=>value===session,isCurrentInteraction:()=>true,selectionIntent:intent,exactSelectionScope:scope,accept(){},fail:reason=>failures.push(reason)});
 const canonical=event=>{const current=workRef.current,next={...event,userId:'actor',revision:current.revision+1};workRef.current={...current,state:applyAction(current.state,next),events:[...current.events,next],revision:next.revision};};
 const previous=globalThis.fetch;globalThis.fetch=async(url,options)=>{calls.push({url,body:JSON.parse(options.body)});return new Response(JSON.stringify({workspace:workRef.current}),{status:200});};
 try{return await run({workRef,intent,scope,conflict,calls,failures,create,canonical,preview:next=>intent.wrap(value=>{range=value;})(next)});}finally{globalThis.fetch=previous;}
}

test('fresh conflict Apply refuses canonical interval-set rather than using old contiguous field range',()=>fixture(async f=>{
 f.canonical({id:'disjoint',type:'selection',payload:{kind:'interval-set',intervals:[{start:2,end:4},{start:7,end:9}],strand:'+'}});assert.equal(f.workRef.current.state.selection.kind,'interval-set');await f.create().resolvePreservedConflict(f.conflict,'apply-reviewed');assert.deepEqual(f.calls,[],'disjoint target must not become range2..5 implicitly');
}));

for(const phase of ['pending','unconfirmed'])test(phase+' shared target refuses retained and newly constructed conflict Apply',()=>fixture(async f=>{
 const old=f.create(),ticket=f.intent.beginSelection(f.scope,'interval-set','selection-pending');assert.ok(ticket);if(phase==='unconfirmed')f.intent.settleSelection(ticket,'unconfirmed');await old.resolvePreservedConflict(f.conflict,'apply-reviewed');await f.create().resolvePreservedConflict(f.conflict,'apply-reviewed');assert.deepEqual(f.calls,[],phase);
}));

test('local same-value selection ABA before React cannot revive old conflict Apply callback',()=>fixture(async f=>{
 const old=f.create();f.preview({start:3,end:6});f.preview({start:2,end:5});await old.resolvePreservedConflict(f.conflict,'apply-reviewed');assert.deepEqual(f.calls,[]);
}));

test('Keep current remains original metadata-only resolution even while target selection is pending',()=>fixture(async f=>{
 f.intent.beginSelection(f.scope,'interval-set','selection-pending');await f.create().resolvePreservedConflict(f.conflict,'keep-current');assert.equal(f.calls.length,1);assert.equal(f.calls[0].body.resolution,'keep-current');assert.equal(f.calls[0].body.revision,1);assert.deepEqual(f.failures,[]);
}));
