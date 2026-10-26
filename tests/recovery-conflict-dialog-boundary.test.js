import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {RecoveryInventory as ActualInventory} from '../src/ActionStatus.js';
import {createActionStatus} from '../shared/action-status.js';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
const require=createRequire(import.meta.url);
let source=await readFile(new URL('../src/RecoveryConflictDialog.jsx',import.meta.url),'utf8');
source=source.replace("from 'react'",`from ${JSON.stringify(pathToFileURL(require.resolve('react')).href)}`)
 .replace("import Modal from './WorkspaceModal.jsx';",'const Modal="test-modal";')
 .replace("import {RecoveryInventory} from './ActionStatus.js';",'const RecoveryInventory="test-inventory";');
source=source.replace("import OriginalOperationRecovery from './OriginalOperationRecovery.jsx';",'const OriginalOperationRecovery="test-original-operations";');
source=source.replace("import PreservedConflictApplication from './PreservedConflictApplication.jsx';",'const PreservedConflictApplication="test-conflict-application";');
source=source.replace("import ConflictResolutionReferences from './ConflictResolutionReferences.jsx';",'const ConflictResolutionReferences="test-resolution-references";');
source=source.replace("import RecoveryGroupNavigation from './RecoveryGroupNavigation.jsx';",'const RecoveryGroupNavigation="test-recovery-groups";');
for(const relative of ['./recovery-overview-context.js','./api.js'])source=source.replace(`from '${relative}'`,`from ${JSON.stringify(new URL(relative,new URL('../src/RecoveryConflictDialog.jsx',import.meta.url)).href)}`);
source=source.replace('return <Modal title="Recovery & conflicts" onClose={onClose}>','return captureDialog(<Modal title="Recovery & conflicts" onClose={onClose}>').replace('</Modal>;','</Modal>);');
source+='\nlet observeDialog=()=>{};function captureDialog(tree){observeDialog(tree);return null;}export function setDialogCapture(fn){observeDialog=fn;}';
const {code}=await transform(source,{loader:'jsx',format:'esm'}),{default:Dialog,setDialogCapture}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
async function withDialog(props,run){const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;let tree;setDialogCapture(value=>{tree=value;});const canvas={width:20,height:20},root=createRoot(canvas);try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Dialog,props)));return await run(tree);}finally{await act(async()=>root.unmount());setDialogCapture(()=>{});if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}}
function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
function text(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(text).join('');}
function entry(key,status='rejected'){return {key,status,error:'Retained',request:{id:key,type:'edit',payload:{start:1,end:2,sequence:'TT'}}};}

test('production recovery dialog reads fresh journal entries inside subscribed render and preserves filtering/actions',async()=>{
 const calls=[],identity={workspaceId:'w',userId:'u'},store={},close=()=>{},exportAll=()=>calls.push(['all']),rejected=entry('rejected'),linked=entry('linked','conflict'),unlinked=entry('unlinked','conflict');let entries=[rejected,linked,unlinked,entry('pending','pending')],reads=0;
 const conflicts=[{id:'server',operationId:'linked',status:'open',actorName:'Peer',parentRevision:4,payload:{sequence:'TT'},reason:'Changed'}];await withDialog({store,identity,readLocalEntries:()=>{reads++;return entries;},conflicts,range:{start:2,end:5},readOnly:false,onClose:close,onExportAll:exportAll,onExportEntry:value=>calls.push(['export',value]),onArchive:value=>calls.push(['archive',value]),onResolve:(...args)=>calls.push(['resolve',...args])},dialog=>{
 assert.equal(dialog.type,'test-modal');assert.equal(dialog.props.title,'Recovery & conflicts');assert.equal(dialog.props.onClose,close);assert.equal(reads,0,'Do not snapshot journal outside subscribed child render');
 const inventory=nodes(dialog).find(n=>n.type==='test-inventory');assert.equal(inventory.props.store,store);assert.equal(inventory.props.identity,identity);
 const first=inventory.props.children(3),firstNodes=nodes(first),rows=firstNodes.filter(n=>n.type==='article');assert.deepEqual(rows.map(n=>n.key),['rejected','unlinked']);assert.equal(reads,1);assert.equal(firstNodes.find(n=>n.type==='button'&&text(n)==='Export local pending operations').props.onClick,exportAll);
 const rowButtons=nodes(rows[0]).filter(n=>n.type==='button');rowButtons.forEach(n=>n.props.onClick());assert.deepEqual(calls,[['export',rejected],['archive',rejected]]);assert.ok(text(rows[0]).includes('Automatic retries are stopped'));
 entries=[entry('new-entry')];const next=inventory.props.children(1);assert.deepEqual(nodes(next).filter(n=>n.type==='article').map(n=>n.key),['new-entry']);assert.equal(reads,2);inventory.props.children(0);assert.equal(reads,2,'Zero inventory should not read journal');
 const server=nodes(dialog).find(n=>n.key==='server');assert.equal(server.type,'test-conflict-application');assert.ok(server.props.conflict===conflicts[0]);assert.deepEqual(server.props.range,{start:2,end:5});assert.equal(server.props.readOnly,false);server.props.onResolve(conflicts[0],'keep-current');assert.deepEqual(calls.slice(2),[['resolve',conflicts[0],'keep-current']]);
 // Apply is now delegated to the real staged child; actual first-review/Confirm
 // canonical payload coverage lives in conflict-review-first-apply-mounted.
 });

});

test('actual canonical RecoveryInventory subscription refreshes journal without recomputing outer dialog',async()=>{
 const identity={workspaceId:'w',userId:'u'},store=createActionStatus(()=>identity);store.setRecovery(1,identity);let entries=[entry('before')],reads=0,rendered;
 await withDialog({store,identity,readLocalEntries:()=>{reads++;return entries;},conflicts:[],range:{start:0,end:0},readOnly:false},async dialog=>{const inventory=nodes(dialog).find(n=>n.type==='test-inventory');
 function Harness(){rendered=ActualInventory(inventory.props);return null;}
 const canvas={width:20,height:20},root=createRoot(canvas);
 try{
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  await act(async()=>root.render(React.createElement(Harness)));assert.ok(text(rendered).includes('Unapplied local edit proposal'));assert.deepEqual(nodes(rendered).filter(n=>n.type==='article').map(n=>n.key),['before']);const before=reads;
  entries=[entry('after')];await act(async()=>store.setRecovery(2,identity));assert.ok(reads>before);assert.deepEqual(nodes(rendered).filter(n=>n.type==='article').map(n=>n.key),['after']);
  const after=reads;await act(async()=>store.setRecovery(3,{workspaceId:'other',userId:'u'}));assert.equal(reads,after);await act(async()=>store.setRecovery(0,identity));assert.equal(nodes(rendered).filter(n=>n.type==='article').length,0);
 }finally{await act(async()=>root.unmount());}
 });
});

test('production server-conflict controls retain readonly gate and App canonical guard delegation',async()=>{
 const conflicts=[{id:'open',status:'open',actorName:'Peer',parentRevision:3,payload:{}},{id:'closed',status:'resolved',payload:{}}];await withDialog({conflicts,range:{start:1,end:1},readOnly:true,readLocalEntries:()=>[]},tree=>{assert.deepEqual(nodes(tree).filter(n=>n.type==='test-conflict-application').map(n=>n.key),['open']);});
 await mountedChrome('RecoveryConflictDialog',{conflicts,range:{start:1,end:1},readOnly:true,readLocalEntries:()=>[],store:createActionStatus(()=>({workspaceId:'w',userId:'u'})),identity:{workspaceId:'w',userId:'u'}},async({all})=>{const choices=all.filter(n=>n.type==='button'&&['Keep current DNA','Apply proposal to selected interval'].includes(chromeText(n)));assert.equal(choices.length,2);for(const button of choices)assert.equal(button.props.disabled,true);assert.ok(all.some(n=>n.type==='p'&&chromeText(n).includes('Current selected project interval: [1, 1)')));});
 const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');assert.match(app,/modal === "conflicts" && <RecoveryConflictDialog store=\{actionStatus\} identity=\{statusIdentity\.current\} readLocalEntries=\{\(\)=>recoveryJournal\.list\(\{workspaceId:work\.id,userId:user\.id\}\)\}/);assert.match(app,/readOnly=\{readOnlyProject\|\|historyIndex!==null\}/);assert.match(app,/onResolve=\{resolvePreservedConflict\}/);assert.ok((await readFile(new URL('../src/workspace-revision-commands.js',import.meta.url),'utf8')).includes('  async function resolvePreservedConflict('));
 assert.match(app,/onExportAll=\{\(\)=>download\("biolens-pending-operations\.json",JSON\.stringify\(recoveryJournal\.list\(/);assert.match(app,/recoveryJournal\.archive\(entry\.request\);setRecoveryCount\(recoveryJournal\.list\(/);
});

test('unreadable proposal inventory retains the subscribed metadata child and a visible failure without actions',async()=>{
 let actions=0;await withDialog({identity:{workspaceId:'w',userId:'u'},readLocalEntries:()=>{throw Error('Storage unavailable');},conflicts:[],range:{start:0,end:0},onExportAll:()=>actions++,onArchive:()=>actions++},tree=>{
 const rendered=nodes(tree).find(n=>n.type==='test-inventory').props.children(2);
 assert.match(text(rendered),/Local proposal inventory is unavailable: Storage unavailable/);
 assert.match(text(rendered),/absence has not been established/);
 assert.ok(nodes(rendered).some(n=>n.type==='test-original-operations'));
 assert.equal(nodes(rendered).filter(n=>n.type==='button').length,0);assert.equal(actions,0);
 });
});
