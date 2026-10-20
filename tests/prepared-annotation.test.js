import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {preparedAnnotationScope,preparedAnnotationLabel} from '../shared/prepared-annotation.js';
import {createWorkspaceFieldStore} from '../shared/workspace-field-store.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
const state={genome:'custom',chrom:'construct',start:0};
const scope=(user='user',workspace='A',mode='pin',source=state)=>preparedAnnotationScope(user,workspace,source,mode);

test('prepared note owner distinguishes account, workspace, locus and tool, not layout or strand',()=>{
  const initial=scope();
  for(const other of [scope('other'),scope('user','B'),scope('user','A','text'),scope('user','A','pin',{...state,chrom:'other'}),scope('user','A','pin',{...state,start:1})])assert.notDeepEqual(other,initial);
  assert.deepEqual(scope('user','A','orbit'),initial);
  assert.equal(preparedAnnotationScope(null,'A',state,'pin').owner,null);
});

test('actual field store retains prepared text across tool unmount, workspace return and fresh local restore',()=>{
  const values=new Map(),storage=()=>({getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)});
  let store=createWorkspaceFieldStore({storage});
  const entry=key=>store.acquire(key.owner,key.panel,'input','');
  const original=entry(scope());store.set(original,'My prepared note');
  const unsubscribe=store.subscribe(original,()=>{});unsubscribe();
  assert.equal(store.value(entry(scope('user','B'))),'');
  assert.equal(store.value(entry(scope('user','A','text'))),'');
  assert.equal(store.value(entry(scope())),'My prepared note');
  store=createWorkspaceFieldStore({storage});
  assert.equal(store.value(entry(scope())),'My prepared note');
  store.set(entry(scope()),'');
  store=createWorkspaceFieldStore({storage});assert.equal(store.value(entry(scope())),'');
});

test('storage failure keeps prepared text in memory with explicit status',()=>{
  const store=createWorkspaceFieldStore({storage:()=>({getItem:()=>null,setItem(){throw Error('quota');}})}),key=scope();
  const entry=store.acquire(key.owner,key.panel,'input','');store.set(entry,'Retained');
  assert.equal(store.value(entry),'Retained');assert.equal(store.status(key.owner).state,'memory-only');assert.match(store.status(key.owner).message,/quota/);
});

test('numeric explicit label and scene omitted label resolve identically, with neutral empty defaults',()=>{
  assert.equal(preparedAnnotationLabel('Prepared','Prepared',3),preparedAnnotationLabel(undefined,'Prepared',3));
  assert.equal(preparedAnnotationLabel(undefined,'',3),'Between 3 and 4');
  assert.equal(preparedAnnotationLabel('','Retained for another placement',3),'Between 3 and 4');
});

test('actual App placement body reads prepared note and never clears next text on delayed acknowledgment',async()=>{
  const app=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),source=(await readFile(new URL('../src/workspace-annotation-commands.js',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
  const signature='  async function placePin({ offset, strand = activeStrand, label, color: pinColor, presentation, openEditor = true }) {';
  const start=source.indexOf(signature),end=source.indexOf('\n  function chooseTool',start);assert.ok(start>=0&&end>start);
  const body=source.slice(start+signature.length,end).trim().replace(/\}$/,'');
  const helperStart=source.indexOf('  function ownsWorkingCommand('),helperEnd=source.indexOf('  function selectFeature(',helperStart);assert.ok(helperStart>=0&&helperEnd>helperStart);const helper=source.slice(helperStart,helperEnd);
  const calls=[];let release;
  const action=async(type,payload)=>{calls.push([type,payload]);await new Promise(resolve=>release=resolve);return {id:'placed'};};
  const env={activeStrand:'+',historyIndex:null,interactionMode:'pin',preparedNote:'Prepared',preparedAnnotationLabel,color:'#abc',action,setNoteEditor:()=>{},setRange:()=>{},setNotice:()=>{},work:{id:'A'},workRef:{current:{id:'A'}},user:{id:'u'},statusIdentity:{current:{userId:'u'}},committedDraftAcceptance:{current:{historyIndex:null}},loadGeneration:{current:0},selectionIntent:{capture:()=>0,isCurrent:()=>true},captureModalSession:()=>0,isCurrentModalSession:()=>true,document:{activeElement:{}}};
  const sourceState={...state,sequence:'ACGTACGT',sequenceRevision:{id:'r1'}};env.work={id:'A',owner:'u',roles:{},state:sourceState};env.workRef.current=env.work;Object.assign(env,{state:sourceState,featureSource:sourceState,featureGeneration:0,featureViewer:false,isCurrentInteraction:()=>true,declaredSourceVersion});
  const invoke=Function('env',`with(env){${helper}\nreturn async({offset,strand=activeStrand,label,color:pinColor,presentation,openEditor=true})=>{${body}}}`)(env);
  const pending=invoke({offset:3});assert.equal(calls[0][1].label,'Prepared');
  assert.equal(calls[0][1].strand,'+');assert.equal(calls[0][1].boundary,3);
  assert.ok(!body.includes('setPreparedNote'),'Placement acknowledgment must not clear later prepared text.');
  release();await pending;assert.equal(calls.length,1);
  assert.match(app,/noteText=\{preparedNote\} onNoteTextChange=\{setPreparedNote\}/);
  assert.match(app,/onDiscardNote=\{\(\)=>setPreparedNote\(''\)\}/);
});
