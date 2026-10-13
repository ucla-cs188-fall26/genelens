import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {applyAction} from '../shared/model.js';
const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),body=source.slice(source.indexOf('  function action('),source.indexOf('  function previewNavigation('));
function harness({viewer=true,historyIndex=null,owner='owner',roles,gate=Promise.resolve()}={}){
 const effects=[],workRef={current:{id:'w',owner,roles:roles??{u:viewer?'viewer':'editor'},revision:0,events:[],state:{genome:'hg38',chrom:'chr1',start:0,sequence:'ACGT',reference:'ACGT',view:{center:2,span:12},annotations:[],tracks:[]}}};
 const queue={current:gate},viewRef={current:{center:2,span:12}},viewDirty={current:false},loadGeneration={current:0};
 const bindings={user:{id:'u'},workRef,historyIndex,state:workRef.current.state,queue,viewRef,viewDirty,loadGeneration,applyAction,splitPresentation:p=>[{},p],setPresentation:p=>effects.push(['presentation',p]),setView:p=>effects.push(['view',p]),setLocalBrowse:p=>effects.push(['browse',p]),fail:p=>effects.push(['error',p]),navigationPreviewRef:{current:null},gestureSamples:{current:[]},submittedActions:{current:new Set()},setPendingActions:()=>{},recordDiagnosticTrigger:()=>{},recoveryJournal:{enqueue:()=>{effects.push(['journal']);throw Error('journal reached');}},api:()=>{effects.push(['HTTP']);throw Error('HTTP reached');}};
 bindings.recoveryRetry={current:null};
 const action=Function(...Object.keys(bindings),`${body};return action;`)(...Object.values(bindings));return {action,effects,workRef};
}
test('actual App action rejects viewer mutations before journal, dispatch and queue; private view/browse preserve construct',async()=>{
 const f=harness(),original=structuredClone(f.workRef.current.state);
 for(const type of ['annotation','updateAnnotation','removeAnnotation','restoreAnnotation','edit','rename','track','batch'])await assert.rejects(f.action(type,{}),/read-only/);
 assert.deepEqual(f.effects,[]);
 await f.action('view',{center:50});await f.action('browse',{genome:'hg38',chrom:'chr2',start:100,end:200,view:{center:150,span:100}});
 assert.deepEqual(f.workRef.current.state,original);assert.equal(f.effects.some(([kind])=>kind==='browse'),true);assert.equal(f.effects.some(([kind])=>['HTTP','journal'].includes(kind)),false);
});
test('viewer historical view respects return-to-live barrier',async()=>{
 const f=harness({historyIndex:2});await assert.rejects(f.action('view',{center:99}),/Return to live/);assert.equal(f.effects.some(([kind])=>kind==='view'),false);
});
test('actual queued action checks a newly revoked permission before journaling or dispatch',async()=>{
 let release;const gate=new Promise(resolve=>release=resolve),f=harness({viewer:false,gate});
 const pending=f.action('updateAnnotation',{id:'a',label:'Draft'});f.workRef.current.roles.u='viewer';release();await assert.rejects(pending,/read-only/);
 assert.equal(f.effects.some(([kind])=>['HTTP','journal'].includes(kind)),false);
});
test('server-compatible owner exception and legacy absent role remain writable at preflight',async()=>{
 for(const options of [{owner:'u',roles:{u:'viewer'}},{roles:{}}]){const f=harness(options);await assert.rejects(f.action('updateAnnotation',{id:'a',label:'Draft'}),/journal reached/);assert.equal(f.effects.some(([kind])=>kind==='journal'),true);}
});
