import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createWorkspaceRevisionCommands} from '../src/workspace-revision-commands.js';
import {createActionStatus} from '../shared/action-status.js';
import {initialState,applyAction} from '../shared/model.js';

// Real dialog/RecoveryInventory/original-operation hooks/revision producer.
// Only read-only journal inventory, native host and HTTP transport are controlled;
// this is not actual App/auth/durable-server/browser proof.
async function fixture(run,{readOnly=false}={}){
 const initial=initialState(),load={id:'load',userId:'actor',revision:1,type:'load',payload:{genome:'custom',chrom:'SIMULATED',start:1000,source:'SIMULATED',sequence:'AACCGGTTAACC'}},state=applyAction(initial,load),conflict={id:'canonical-conflict',status:'open',actor:'actor',actorName:'Original actor',parentRevision:0,reason:'Original edit overlapped a newer edit.',payload:{start:0,end:1,sequence:'TT'}},work={id:'work-A',owner:'actor',initial,state,events:[load],revision:1,conflicts:[conflict]},identity={workspaceId:work.id,userId:'actor'},statusIdentity={current:identity},workRef={current:work},calls=[],accepted=[],failures=[];let lifetime=true;
 const commands=createWorkspaceRevisionCommands({work,user:{id:'actor'},state,range:{start:2,end:5},historyIndex:null,readOnlyProject:readOnly,bookmarkName:'',bookmarkNameIntent:{current:0},workRef,statusIdentity,loadGeneration:{current:1},committedDraftAcceptance:{current:{historyIndex:null}},navigationPreviewRef:{current:null},isCurrentInteraction:()=>lifetime,accept:value=>accepted.push(value),fail:reason=>failures.push(reason)});
 const previous=globalThis.fetch;globalThis.fetch=async(url,options)=>{calls.push({url,method:options.method,body:JSON.parse(options.body)});return new Response(JSON.stringify({workspace:work}),{status:200,headers:{'Content-Type':'application/json'}});};
 try{return await mountedChrome('RecoveryConflictDialog',{store:createActionStatus(()=>identity),identity,readLocalEntries:()=>[],conflicts:[conflict],range:{start:2,end:5},readOnly,events:work.events,onResolve:commands.resolvePreservedConflict,onClose(){}},context=>run({...context,conflict,calls,accepted,failures,statusIdentity,workRef,retire:()=>{lifetime=false;}}));}finally{globalThis.fetch=previous;}
}
const apply=all=>all.find(node=>node.type==='button'&&chromeText(node)==='Apply proposal to selected interval');

test('actual first conflict Apply prepares exact review without invoking original resolution transport',()=>fixture(async({all,calls})=>{
 const button=apply(all);assert.ok(button);assert.equal(button.props.disabled,false);assert.ok(all.some(node=>node.type==='p'&&chromeText(node).includes('Current selected project interval: [2, 5)')));assert.ok(all.some(node=>node.type==='pre'&&chromeText(node).includes('"sequence": "TT"')));assert.deepEqual(calls,[]);
 await act(async()=>button.props.onClick());assert.deepEqual(calls,[],'first Apply must show target/delta review before any original resolution request');
}));

test('actual Keep current positive still delegates canonical resolution endpoint exactly once',()=>fixture(async({all,calls,accepted,failures})=>{
 const button=all.find(node=>node.type==='button'&&chromeText(node)==='Keep current DNA');assert.ok(button);await act(async()=>button.props.onClick());assert.deepEqual(calls,[{url:'/api/workspaces/work-A/conflicts/canonical-conflict/resolve',method:'POST',body:{revision:1,resolution:'keep-current',payload:{start:2,end:5,sequence:'TT'}}}]);assert.equal(accepted.length,1);assert.deepEqual(failures,[]);
}));

test('original current actor/head/lifetime guards remain before transport even through retained actual Apply',async()=>{
 for(const retirement of ['actor','head','lifetime'])await fixture(async({all,calls,statusIdentity,workRef,retire})=>{const retained=apply(all).props.onClick;if(retirement==='actor')statusIdentity.current={workspaceId:'work-A',userId:'other'};if(retirement==='head')workRef.current={...workRef.current,revision:2};if(retirement==='lifetime')retire();await act(async()=>retained());assert.deepEqual(calls,[],retirement);});
});

test('actual readonly recovery controls retain original visible mutation gates',()=>fixture(async({all,calls})=>{const choices=all.filter(node=>node.type==='button'&&['Apply proposal to selected interval','Keep current DNA'].includes(chromeText(node)));assert.equal(choices.length,2);assert.ok(choices.every(node=>node.props.disabled));assert.deepEqual(calls,[]);},{readOnly:true}));
