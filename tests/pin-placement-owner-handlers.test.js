import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSelectionIntent} from '../shared/selection-intent.js';
import {preparedAnnotationLabel} from '../shared/prepared-annotation.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=await readFile(new URL('../src/workspace-annotation-commands.js',import.meta.url),'utf8');
const start=source.indexOf('  async function placePin('),end=source.indexOf('  function chooseTool(',start);assert.ok(start>=0&&end>start);
const helperStart=source.indexOf('  function ownsWorkingCommand('),helperEnd=source.indexOf('  function selectFeature(',helperStart);assert.ok(helperStart>=0&&helperEnd>helperStart);const helper=source.slice(helperStart,helperEnd);
function fixture(){
 const calls=[],intent=createSelectionIntent();let resolve,reject,currentModal={};
 const env={historyIndex:null,activeStrand:'+',interactionMode:'pin',preparedNote:'Prepared',preparedAnnotationLabel,color:'#abc',work:{id:'A'},workRef:{current:{id:'A'}},user:{id:'u'},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration:{current:4},selectionIntent:intent,document:{activeElement:{}},captureModalSession:()=>currentModal,isCurrentModalSession:token=>token===currentModal};
 env.action=(...args)=>{calls.push(['action',...args]);return new Promise((yes,no)=>{resolve=yes;reject=no;});};
 const state={genome:'custom',chrom:'source',start:100,sequence:'ACGTACGT',sequenceRevision:{id:'r1'}};env.work={id:'A',owner:'u',roles:{},state};env.workRef.current=env.work;Object.assign(env,{state,featureSource:state,featureGeneration:4,featureViewer:false,isCurrentInteraction:()=>true,declaredSourceVersion});
 env.setRange=intent.wrap(value=>calls.push(['range',value]));env.setNoteEditor=value=>calls.push(['editor',value]);env.setNotice=value=>calls.push(['notice',value]);
 const place=Function('env',`with(env){${helper}\n${source.slice(start,end)};return placePin;}`)(env);
 return {env,calls,intent,place,resolve:()=>resolve({id:'saved-A'}),reject:()=>reject(Error('Save rejected')),newModal:()=>{currentModal={};}};
}
test('current scene and numeric placements keep original payload and no-autofocus contract',async()=>{
 for(const openEditor of [true,false]){const f=fixture(),pending=f.place({offset:3,openEditor});assert.equal(f.calls[0][2].label,'Prepared');assert.equal(f.calls[0][2].boundary,3);f.resolve();assert.deepEqual(await pending,{id:'saved-A'});assert.equal(f.calls.some(([kind])=>kind==='editor'),openEditor);assert.deepEqual(f.calls.find(([kind])=>kind==='range'),['range',{start:3,end:3}]);}
});
test('late placement never overwrites newer workspace, actor, navigation, modal or committed replay',async()=>{
 for(const kind of ['workspace','actor','navigation','modal','replay']){const f=fixture(),pending=f.place({offset:3});if(kind==='workspace')f.env.workRef.current={id:'B'};if(kind==='actor')f.env.statusIdentity.current.userId='v';if(kind==='navigation')f.env.loadGeneration.current++;if(kind==='modal')f.newModal();if(kind==='replay')f.env.committedDraftAcceptance.current.historyIndex=2;f.resolve();await pending;assert.deepEqual(f.calls.map(c=>c[0]),['action'],kind);}
});
test('new range, tool and numeric boundary intent invalidate before React state publication',async()=>{
 for(const kind of ['range','tool','boundary']){const f=fixture(),pending=f.place({offset:3});const set=f.intent.wrap(()=>{});set(kind==='range'?{start:10,end:12}:kind);f.resolve();await pending;assert.deepEqual(f.calls.map(c=>c[0]),['action'],kind);}
 assert.match(app,/setInteractionMode:intent.wrap\(rawSetInteractionMode\)/);assert.match(app,/setNumericPinBoundary:intent.wrap\(rawSetNumericPinBoundary\)/);
});
test('different current focus prevents old placement selecting or opening an editor',async()=>{
 const f=fixture(),pending=f.place({offset:3});f.env.document.activeElement={isConnected:true};f.resolve();await pending;assert.deepEqual(f.calls.map(c=>c[0]),['action']);
});
test('stale placement rejection cannot reach caller focus/error callbacks; current rejection remains visible',async()=>{
 const stale=fixture(),p=stale.place({offset:3});stale.env.workRef.current={id:'B'};stale.reject();await p;assert.deepEqual(stale.calls.map(c=>c[0]),['action']);
 const current=fixture(),q=current.place({offset:3});current.reject();await assert.rejects(q,/Save rejected/);
});
test('unverified or already-historical placement does not dispatch',async()=>{
 for(const kind of ['actor','render-replay','committed-replay']){const f=fixture();if(kind==='actor')f.env.statusIdentity.current.userId=null;if(kind==='render-replay')f.env.historyIndex=1;if(kind==='committed-replay')f.env.committedDraftAcceptance.current.historyIndex=1;await f.place({offset:3});assert.equal(f.calls.length,0);}
});
test('selection tokens belong to one canonical intent and preserve updater forwarding',()=>{
 const a=createSelectionIntent(),b=createSelectionIntent(),token=a.capture();assert.equal(a.isCurrent(token),true);assert.equal(b.isCurrent(token),false);let received;const update=x=>x;a.wrap(value=>{received=value;})(update);assert.equal(received,update);assert.equal(a.isCurrent(token),false);
});
