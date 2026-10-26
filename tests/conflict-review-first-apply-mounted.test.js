import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createActionStatus} from '../shared/action-status.js';
import {initialState,applyAction} from '../shared/model.js';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {createModalSession} from '../shared/modal-session.js';

// Real dialog/RecoveryInventory/original-operation hooks/revision producer.
// Only read-only journal inventory, native host and HTTP transport are controlled;
// this is not actual App/auth/durable-server/browser proof.
async function fixture(run,{readOnly=false}={}){
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:1000,source:'SIMULATED',sequence:'AACCGGTTAACC'}},state=applyAction(initial,load),conflict={id:'canonical-conflict',status:'open',actor:'actor',actorName:'Original actor',parentRevision:0,reason:'Original edit overlapped a newer edit.',payload:{start:0,end:1,sequence:'TT'}},work={id:'work-A',owner:'actor',initial,state,events:[load],revision:1,conflicts:[conflict]},identity={workspaceId:work.id,userId:'actor'},statusIdentity={current:identity},workRef={current:work},calls=[],accepted=[],failures=[];let lifetime=true;const selectionIntent=createSelectionIntent(),exactSelectionScope={},modal=createModalSession('actor:work-A'),reviewOwner={},reviewScope={owner:reviewOwner,isCurrent:()=>lifetime};
 const commands=createWorkspaceRevisionCommands({selectionIntent,exactSelectionScope,captureModalSession:modal.capture,isCurrentModalSession:modal.isCurrent,work,user:{id:'actor'},state,range:{start:2,end:5},historyIndex:null,readOnlyProject:readOnly,bookmarkName:'',bookmarkNameIntent:{current:0},workRef,statusIdentity,loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},isCurrentInteraction:()=>lifetime,accept:value=>accepted.push(value),fail:reason=>failures.push(reason)});
 const transport={wait:null,error:null};const previous=globalThis.fetch;globalThis.fetch=async(url,options)=>{calls.push({url,method:options.method,body:JSON.parse(options.body)});if(transport.wait)await transport.wait;if(transport.error)throw transport.error;return new Response(JSON.stringify({workspace:work}),{status:200,headers:{'Content-Type':'application/json'}});};
 try{return await mountedChrome('RecoveryConflictDialog',{store:createActionStatus(()=>identity),identity,readLocalEntries:()=>[],conflicts:[conflict],range:{start:2,end:5},readOnly,events:work.events,onResolve:commands.resolvePreservedConflict,onPrepareConflict:commands.preparePreservedConflict,onConfirmConflict:commands.applyPreparedConflict,reviewScope,onClose(){}},context=>run({...context,conflict,calls,accepted,failures,statusIdentity,workRef,selectionIntent,exactSelectionScope,modal,reviewScope,transport,retire:()=>{lifetime=false;}}));}finally{globalThis.fetch=previous;}
}
const apply=all=>all.find(node=>node.type==='button'&&chromeText(node)==='Apply proposal to selected interval');

test('actual first conflict Apply prepares exact review without invoking original resolution transport',()=>fixture(async({all,calls,env})=>{
 const button=apply(all);assert.ok(button);assert.equal(button.props.disabled,false);assert.ok(all.some(node=>node.type==='p'&&chromeText(node).includes('Current selected project interval: [2, 5)')));assert.ok(all.some(node=>node.type==='pre'&&chromeText(node).includes('"sequence": "TT"')));assert.deepEqual(calls,[]);
 await act(async()=>button.props.onClick({currentTarget:env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)==='Apply proposal to selected interval')}));assert.deepEqual(calls,[],'first Apply must show target/delta review before any original resolution request');
 const nodes=env.nativeNodes();assert.ok(nodes.some(node=>node.tag==='h4'&&chromeText(node)==='Review conflict application'));assert.ok(nodes.some(node=>node.tag==='pre'&&chromeText(node).includes('AA[TT]GTTAACC')));
 const confirm=nodes.find(node=>node.tag==='button'&&chromeText(node)==='Confirm reviewed application');assert.ok(confirm);await act(async()=>confirm.props.onClick());assert.deepEqual(calls,[{url:'/api/workspaces/work-A/conflicts/canonical-conflict/resolve',method:'POST',body:{revision:1,resolution:'apply-reviewed',payload:{start:2,end:5,sequence:'TT'}}}]);
}));

test('actual Keep current positive still delegates canonical resolution endpoint exactly once',()=>fixture(async({all,calls,accepted,failures})=>{
 const button=all.find(node=>node.type==='button'&&chromeText(node)==='Keep current DNA');assert.ok(button);await act(async()=>button.props.onClick());assert.deepEqual(calls,[{url:'/api/workspaces/work-A/conflicts/canonical-conflict/resolve',method:'POST',body:{revision:1,resolution:'keep-current',payload:{start:2,end:5,sequence:'TT'}}}]);assert.equal(accepted.length,1);assert.deepEqual(failures,[]);
}));

test('original current actor/head/lifetime guards remain before transport even through retained actual Apply',async()=>{
 for(const retirement of ['actor','head','lifetime'])await fixture(async({all,calls,statusIdentity,workRef,retire})=>{const retained=apply(all).props.onClick;if(retirement==='actor')statusIdentity.current={workspaceId:'work-A',userId:'other'};if(retirement==='head')workRef.current={...workRef.current,revision:2};if(retirement==='lifetime')retire();await act(async()=>retained());assert.deepEqual(calls,[],retirement);});
});

test('actual readonly recovery controls retain original visible mutation gates',()=>fixture(async({all,calls})=>{const choices=all.filter(node=>node.type==='button'&&['Apply proposal to selected interval','Keep current DNA'].includes(chromeText(node)));assert.equal(choices.length,2);assert.ok(choices.every(node=>node.props.disabled));assert.deepEqual(calls,[]);},{readOnly:true}));

const nativeButton=(env,label)=>env.nativeNodes().find(node=>node.tag==='button'&&chromeText(node)===label);
async function reviewNow(env){const button=nativeButton(env,'Apply proposal to selected interval');await act(async()=>button.props.onClick({currentTarget:button}));return nativeButton(env,'Confirm reviewed application');}

test('unwired and partial conflict review capabilities explain unavailable and never invoke transport',()=>fixture(async({render,env,calls})=>{
 for(const changes of [{onPrepareConflict:undefined,onConfirmConflict:undefined,reviewScope:undefined},{onConfirmConflict:undefined}]){await render(changes);const button=nativeButton(env,'Apply proposal to selected interval');assert.equal(button.props.disabled,true);assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&chromeText(node).includes('comparison is unavailable')));await act(async()=>button.props.onClick());assert.deepEqual(calls,[]);}
}));

test('Cancel preserves target and original proposal; retained Confirm and Cancel cannot adopt a new review',()=>fixture(async({env,calls,workRef})=>{
 const original=workRef.current,confirm=await reviewNow(env),cancel=nativeButton(env,'Cancel review');assert.ok(confirm);await act(async()=>cancel.props.onClick());assert.equal(nativeButton(env,'Confirm reviewed application'),undefined);assert.ok(workRef.current===original,'cancel changed canonical work');assert.deepEqual(calls,[]);
 await reviewNow(env);await act(async()=>cancel.props.onClick());assert.ok(nativeButton(env,'Confirm reviewed application'),'old Cancel retired fresh review');await act(async()=>confirm.props.onClick());assert.deepEqual(calls,[],'old Confirm adopted fresh review');
}));

test('same-header render keeps review but actual modal ABA revokes retained Confirm',()=>fixture(async({env,render,calls,modal,conflict})=>{
 const confirm=await reviewNow(env);await render({conflicts:[structuredClone(conflict)]});assert.ok(nativeButton(env,'Confirm reviewed application'));modal.intent();await act(async()=>confirm.props.onClick());assert.deepEqual(calls,[]);
}));

test('double Confirm shares one held request; closing the local review does not imply cancellation',()=>fixture(async({env,calls,transport})=>{
 let release;transport.wait=new Promise(resolve=>{release=resolve;});const confirm=await reviewNow(env);let first,second;await act(async()=>{first=confirm.props.onClick();second=confirm.props.onClick();});assert.equal(calls.length,1);assert.ok(first===second,'double Confirm returned a different flight');assert.equal(nativeButton(env,'Confirm reviewed application').props.disabled,true);assert.ok(env.nativeNodes().some(node=>node.tag==='p'&&chromeText(node).includes('confirmation in progress')));await act(async()=>nativeButton(env,'Cancel review').props.onClick());assert.equal(calls.length,1);assert.equal(nativeButton(env,'Apply proposal to selected interval').props.disabled,true,'closing review must not permit a duplicate held resolution');const keep=nativeButton(env,'Keep current DNA');assert.equal(keep.props.disabled,true);await act(async()=>keep.props.onClick());assert.equal(calls.length,1);release();await act(async()=>first);assert.equal(nativeButton(env,'Confirm reviewed application'),undefined);assert.equal(nativeButton(env,'Apply proposal to selected interval').props.disabled,false);
}));

test('uncertain transport presents safe outcome text without claiming Saved',()=>fixture(async({env,transport})=>{
 transport.error=Error('Connection lost');const confirm=await reviewNow(env);await act(async()=>confirm.props.onClick());const text=env.nativeNodes().filter(node=>node.tag==='p').map(chromeText).join(' ');assert.match(text,/unconfirmed|unavailable/);assert.doesNotMatch(text,/Saved|successfully applied/);
}));

test('actual recovery dialog uses shared broad destination name without issuing any original operation',()=>fixture(async({all,calls})=>{assert.ok(all.some(node=>node.type==='h2'&&chromeText(node)==='Recovery & conflicts'));assert.deepEqual(calls,[]);}));
