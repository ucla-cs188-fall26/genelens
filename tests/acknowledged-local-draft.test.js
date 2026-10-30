import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useEffect} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFileSync} from 'node:fs';
import {acknowledgedLocalDraft} from '../shared/acknowledged-local-draft.js';
import {prepareAnalysisDraft} from '../shared/automatic-analysis.js';
import {initialState,applyAction} from '../shared/model.js';
const draft={owner:'w',operationId:'durable',genome:'custom',chrom:'x',start:0,sequence:'TCGT',sequenceRevision:{id:'draft',parentId:'base'}};
const work={id:'w',revision:2,state:{genome:'custom',chrom:'x',start:0,sequence:'TCGT',sequenceRevision:{id:'durable',parentId:'base'}}};
test('real editor draft lineage distinguishes repeated text before queued acknowledgments',()=>{
 assert.match(readFileSync(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8'),/onDraft\?\.\(\{\.\.\.draft,operationId,owner:recoveryKey/);
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',tracks:[]}});
 const edit=sequence=>({start:0,end:1,sequence});
 const first=prepareAnalysisDraft(state,null,edit('T'),'draft1');
 const second=prepareAnalysisDraft(state,first,edit('A'),'draft2');
 const third=prepareAnalysisDraft(state,second,edit('T'),'draft3');
 const ack={id:'w',state:applyAction(state,{id:'durable1',type:'edit',payload:edit('T')})};
 const contextual=(value,operationId)=>({...value,operationId,owner:'w',genome:state.genome,chrom:state.chrom,start:state.start,status:'pending'});
 assert.equal(acknowledgedLocalDraft(contextual(first,'durable1'),ack),null);
 const latest=contextual(third,'durable3');assert.equal(latest.sequence,ack.state.sequence);assert.equal(acknowledgedLocalDraft(latest,ack),latest);
 const ack2={id:'w',state:applyAction(ack.state,{id:'durable2',type:'edit',payload:edit('A')})};
 assert.equal(acknowledgedLocalDraft(contextual(second,'durable2'),ack2),null);
 const ack3={id:'w',state:applyAction(ack2.state,{id:'durable3',type:'edit',payload:edit('T')})};assert.equal(acknowledgedLocalDraft(latest,ack3),null);
});
test('cleanup requires exact owner/locus/content and does not erase newer equal-text lineage',()=>{
 assert.equal(acknowledgedLocalDraft(draft,work),null);
 for(const changed of [{...draft,owner:'other'},{...draft,operationId:undefined,genome:'hg38'},{...draft,operationId:undefined,chrom:'y'},{...draft,operationId:undefined,start:1},{...draft,operationId:undefined,sequence:'ACGT'},{...draft,operationId:'newer',sequenceRevision:{id:'newer',parentId:'draft'}}])assert.equal(acknowledgedLocalDraft(changed,work),changed);
 assert.equal(acknowledgedLocalDraft(draft,null),draft);assert.equal(acknowledgedLocalDraft(null,work),null);
 const {operationId:omittedOperation,...legacyDraft}=draft;
 const recovered={...legacyDraft,sequenceRevision:null,status:'recovered'};assert.equal(acknowledgedLocalDraft(recovered,work),null);
 assert.equal(acknowledgedLocalDraft(legacyDraft,work),null);
 const unresolved={...recovered,sequence:'AAAA'};assert.equal(acknowledgedLocalDraft(unresolved,work),unresolved);
});
test('actual App passive cleanup reuses only the exact captured draft acknowledgment',()=>{
 const source=readFileSync(new URL('../src/workspace-editor-controller.js',import.meta.url),'utf8').replaceAll('\r','');
 const begin=source.indexOf('  useEffect(()=>{\n    if(!localDraft)return;'),ending='  },[work?.id,work?.state.sequence,work?.state.sequenceRevision?.id,localDraft]);',end=source.indexOf(ending,begin);assert.ok(begin>=0&&end>begin);
 const install=new Function('useEffect','scope',`with(scope){${source.slice(begin,end+ending.length)}}`);
 function cleanup(captured,previous,workspace=work){let calls=0,result=previous,updates=0;install(effect=>effect(),{localDraft:captured,work:workspace,globalThis,recordDiagnosticTrigger(){},acknowledgedLocalDraft(value,owner){calls++;return acknowledgedLocalDraft(value,owner);},setLocalDraft(update){updates++;result=update(previous);}});return {calls,result,updates};}
 assert.deepEqual(cleanup(draft,draft),{calls:1,result:null,updates:1});
 const newer={...draft,operationId:'newer'};assert.deepEqual(cleanup(draft,newer),{calls:2,result:newer,updates:1});
 assert.deepEqual(cleanup(draft,{...newer,owner:'other'}),{calls:1,result:null,updates:1});
 assert.deepEqual(cleanup({...draft,owner:'other'},newer),{calls:1,result:newer,updates:1});
 assert.deepEqual(cleanup(newer,newer),{calls:1,result:newer,updates:0});
});
test('actual App publication lines batch acknowledged cleanup without a second passive render',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const source=readFileSync(new URL('../src/workspace-transport.js',import.meta.url),'utf8');
 const normalized=source.replaceAll('\r',''),begin=normalized.indexOf('      workRef.current = w;'),ending='      setWork(w);',end=normalized.indexOf(ending,begin);assert.ok(begin>=0&&end>begin);
 const snippet=normalized.slice(begin,end+ending.length);assert.ok(snippet.includes('setLocalDraft(previous=>acknowledgedLocalDraft(previous,w));\n      setWork(w);'));
 // Execute the ACTUAL publication slice, including its optional source seam.
 // This original React-batching fixture intentionally has no native candidate.
 const publish=new Function('w','workRef','setLocalDraft','setWork','acknowledgedLocalDraft','publication','publicationOwner','sameWorkspace',snippet);
 let accept,setDraft,observed=[];const initial={...work,revision:1,state:{...work.state,sequence:'ACGT'}},ref={current:initial};
 function Harness(){const [current,setWork]=useState(initial),[local,setLocal]=useState(draft);setDraft=setLocal;accept=w=>{if(!ref.current||w.id!==ref.current.id||w.revision>=ref.current.revision)publish(w,ref,setLocal,setWork,acknowledgedLocalDraft,undefined,undefined,ref.current?.id===w.id);};observed.push({current,local});useEffect(()=>{if(local&&(local.owner!==current.id||acknowledgedLocalDraft(local,current)===null))setLocal(previous=>previous?.owner!==current.id?null:acknowledgedLocalDraft(previous,current));},[current,local]);return null;}
 const canvas={width:10,height:10},root=createRoot(canvas);
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));observed=[];
  await act(async()=>accept(work));assert.equal(observed.length,1);assert.equal(observed[0].local,null);assert.equal(observed[0].current,work);
  const newer={...draft,operationId:'next-op',sequenceRevision:{id:'next',parentId:'durable'}};await act(async()=>setDraft(newer));observed=[];await act(async()=>accept({...work,revision:1}));assert.equal(observed.length,0);assert.equal(ref.current,work);
  await act(async()=>accept({...work}));assert.equal(observed.at(-1).local,newer);
  await act(async()=>accept({...work,id:'other'}));assert.equal(observed.at(-1).local,null,'existing passive workspace-switch cleanup remains');
 }finally{await act(async()=>root.unmount());}
});
test('accepted exact edit remains acknowledged through coalesced collaborators and source resets',()=>{
 const state=applyAction(initialState(),{id:'seed',type:'load',payload:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',tracks:[]}});
 const own={id:'own',type:'edit',payload:{start:0,end:1,sequence:'T'}},pending={...draft,...prepareAnalysisDraft(state,null,own.payload),operationId:'own'};
 let current=applyAction(state,own),events=[own];
 for(const event of [{id:'same',type:'edit',payload:{start:0,end:1,sequence:'T'}},{id:'different',type:'edit',payload:{start:0,end:1,sequence:'G'}},{id:'load-other',type:'load',payload:{genome:'custom',chrom:'other',start:0,sequence:'AAAA',tracks:[]}}]){
  current=applyAction(current,event);events=[...events,event];const accepted={id:'w',state:current,events};assert.equal(acknowledgedLocalDraft(pending,accepted),null);
  const newer={...pending,operationId:'not-accepted',sequence:current.sequence};assert.equal(acknowledgedLocalDraft(newer,accepted),newer);
 }
 assert.equal(acknowledgedLocalDraft(pending,{id:'other-owner',state:current,events}),pending);
 assert.equal(acknowledgedLocalDraft(pending,{id:'w',state:current,events:[{id:'own',type:'view'}]}),pending);
});
test('actual editor synchronization effect reconciles advanced authoritative DNA when final saving count clears',async()=>{
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const source=readFileSync(new URL('../src/InlineSequenceEditor.jsx',import.meta.url),'utf8');
 const ending='  }, [state.sequence, lifetimeIdentity,acknowledgedEvents,saving]);';
 const normalized=source.replaceAll('\r',''),begin=normalized.indexOf('  useEffect(() => {\n    if (lastIdentity.current');assert.ok(begin>=0);const end=normalized.indexOf(ending,begin);assert.ok(end>begin);
 const install=new Function('useEffect','scope',`with(scope){${normalized.slice(begin,end+ending.length)}}`);
 const shadow={current:'TCGT'},pending={current:1},analysisDraft={current:{sequence:'TCGT'}};let state={sequence:'TCGT'},events=[],setSaving,shown,failed=null;
 function Harness(){const [saving,save]=useState(1),[sequence,setSequence]=useState(shadow.current);setSaving=save;shown=sequence;install(useEffect,{state,lifetimeIdentity:'same',acknowledgedEvents:events,saving,lastIdentity:{current:'same'},readOnly:false,failed,displayedAuthoritative:state.sequence,pending,analysisDraft,shadow,setSequence});return null;}
 const canvas={width:10,height:10},root=createRoot(canvas);
 try{await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:10,height:10,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Harness)));
  state={sequence:'GCGT'};events=[{id:'own'},{id:'remote'}];await act(async()=>root.render(React.createElement(Harness)));assert.equal(shown,'TCGT');pending.current=0;await act(async()=>setSaving(0));assert.equal(shown,'GCGT');assert.equal(shadow.current,'GCGT');assert.equal(analysisDraft.current,null);
  pending.current=1;await act(async()=>setSaving(1));failed={sequence:'AAAA'};state={sequence:'CCCC'};await act(async()=>root.render(React.createElement(Harness)));pending.current=0;await act(async()=>setSaving(0));assert.equal(shown,'GCGT','failed recovery is not overwritten');
 }finally{await act(async()=>root.unmount());}
});
