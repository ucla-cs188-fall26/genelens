import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createWorkspaceViewCommands} from '../src/workspace-view-commands.js';

function fixture(){
 const state={genome:'hg38',chrom:'chr1',start:100,sequence:'ACGT',sequenceRevision:{id:'source'},view:{center:102,span:72}};
 const work={id:'A',owner:'u',revision:1,events:[{id:'load',type:'load'}],state};
 const workRef={current:work},statusIdentity={current:{userId:'u'}},loadGeneration={current:4},history={current:null},token={},lifetime={current:token},errors=[],requests=[];
 let reject;
 const input={work,user:{id:'u'},workRef,statusIdentity,loadGeneration,readCommittedDraftAcceptance:()=>({historyIndex:history.current}),isCurrentInteraction:()=>lifetime.current===token,historyIndex:null,readOnlyProject:false,chromosomes:[{name:'chr1',size:1000000},{name:'chr2',size:1000000}],state,range:{start:0,end:0},selected:null,shownView:state.view,viewRef:{current:state.view},viewDirty:{current:false},viewFrame:{current:null},viewTimer:{current:null},gestureSamples:{current:[]},navigationPreviewRef:{current:null},setPresentation:()=>{},setView:()=>{},setReplayView:()=>{},action:()=>{throw Error('Navigation error reporting must not create a durable action');},navigate:target=>{requests.push(target);loadGeneration.current++;return new Promise((_resolve,failed)=>{reject=failed;});},fail:message=>errors.push(message)};
 return {input,workRef,statusIdentity,loadGeneration,history,lifetime,errors,requests,issue(){const pending=createWorkspaceViewCommands(input).pinchChromosome({name:'chr2',size:1000000},50000);assert.deepEqual(requests,[{chrom:'chr2',start:0,end:100000}]);assert.equal(typeof reject,'function');return pending;},reject:message=>reject(Error(message))};
}
test('actual chromosome pinch keeps current owned navigation failures actionable',{timeout:5000},async()=>{
 const f=fixture(),pending=f.issue();assert.equal(f.loadGeneration.current,5,'Catch observes actual navigation-issued generation');f.reject('Current navigation failed');await pending;assert.deepEqual(f.errors,['Current navigation failed']);
});
test('actual chromosome pinch suppresses retired history ABA failure without changing scalar owner',{timeout:5000},async()=>{
 const f=fixture(),pending=f.issue(),generation=f.loadGeneration.current,head=f.workRef.current;
 f.history.current=2;f.lifetime.current={};f.history.current=null;f.lifetime.current={};
 assert.equal(f.loadGeneration.current,generation);assert.equal(f.workRef.current,head);f.reject('Old navigation failed');await pending;assert.deepEqual(f.errors,[]);
});
test('existing actor, workspace and newer-navigation guards remain effective',{timeout:5000},async()=>{
 for(const change of [f=>{f.statusIdentity.current.userId='v';},f=>{f.workRef.current={...f.workRef.current,id:'B'};},f=>{f.loadGeneration.current++;},f=>{f.history.current=2;}]){
  const f=fixture(),pending=f.issue();change(f);f.reject('Retired navigation failed');await pending;assert.deepEqual(f.errors,[]);
 }
});
test('optional predicate does not change standalone factory current-error contract',{timeout:5000},async()=>{
 const f=fixture();delete f.input.isCurrentInteraction;const pending=f.issue();f.reject('Current standalone error');await pending;assert.deepEqual(f.errors,['Current standalone error']);
});
test('App connects existing stable committed lifetime to factory and both chromosome error catches',async()=>{
 const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8');
 const factory=source.slice(source.indexOf('createWorkspaceViewCommands({'),source.indexOf('});',source.indexOf('createWorkspaceViewCommands({')));
 assert.match(factory,/isCurrentInteraction:\(\)=>committedSceneCardLifetime.current===sceneCardLifetime/);
 const open=source.slice(source.indexOf('  async function openReferenceChromosome('),source.indexOf('  function retryChromosomeMetadata('));
 assert.match(open,/catch\(error\)\{if\(committedSceneCardLifetime.current===sceneCardLifetime&&/);
 const start=source.indexOf('onChromosome={async c => {');assert.ok(start>=0);const callback=source.slice(start,start+3500);
 assert.match(callback,/catch\(error\)\{if\(committedSceneCardLifetime.current===sceneCardLifetime&&/);
});
