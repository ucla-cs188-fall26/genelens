import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useState,useLayoutEffect,Suspense,startTransition} from 'react';
import {createRoot} from '@react-three/fiber';
import {acceptEditorDraft,editorDraftOrigin} from '../shared/accept-editor-draft.js';
import {createAutomaticPublisher,captureAutomaticEvidence} from '../shared/automatic-presentation.js';
const work={id:'A',state:{genome:'custom',chrom:'x',start:0,sequence:'ACGT',sequenceRevision:{id:'r1'},tracks:[]}};
const origin=editorDraftOrigin(work),context={...origin,historyIndex:null,domain:'project',sequence:'ACGT',revision:'r1'};
const draft={...origin,sequence:'TCGT',sequenceRevision:{id:'draft1'},status:'pending'};
const result={owner:'A',source:{...context},motifs:{hits:[]}};
test('guarded draft acceptance covers stale ownership/replay/source, recovery and explicit discard',()=>{
  let actualContext={...context},shown=result,stored='unset',clears=0;
  const publisher=createAutomaticPublisher({readContext:()=>actualContext,transition:fn=>fn(),setPresentation:value=>{shown=typeof value==='function'?value(shown):value;if(shown===null)clears++;}});
  publisher.publish(result,'ready');
  const options={origin,committed:{origin,historyIndex:null},currentWork:work,publisher,setDraft:value=>{stored=value;}};
  for(const patch of [{origin:{...origin,owner:'old'}},{committed:{origin,historyIndex:0}},{committed:{origin:{...origin,chrom:'other'},historyIndex:null}},{currentWork:{...work,id:'B'}},{draft:{...draft,owner:'foreign'}}])assert.equal(acceptEditorDraft({...options,draft,...patch}),false);
  assert.equal(stored,'unset');assert.equal(clears,0);
  assert.equal(acceptEditorDraft({...options,draft:{...draft,status:'recovered',sequenceRevision:null}}),true);assert.equal(shown,null);assert.equal(publisher.getLatest('A'),result);
  actualContext={...context,sequence:draft.sequence,revision:'draft1'};
  assert.equal(acceptEditorDraft({...options,draft:null}),true);assert.equal(stored,null);assert.equal(clears,1,'already-enqueued literal clear need not be repeated on discard');
  actualContext={...context,domain:'reference'};shown=result;
  assert.equal(acceptEditorDraft({...options,draft}),true);assert.equal(shown,result);assert.equal(clears,1);
  actualContext={...context};assert.equal(publisher.invalidateDraft(context),false);assert.equal(clears,1);
});
test('mounted same-event draft and urgent clear commit together; suspended prior ready cannot return and archive retains original lineage',async()=>{
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  for(const [suspend,batchInvalidation] of [[false,true],[true,true],[false,false]]){
    const canvas={width:20,height:20},root=createRoot(canvas);let publisher,submit,committedValue,commitCount=0,release,blocked=suspend;
    const wait=new Promise(resolve=>release=resolve),publication={current:context},acceptance={current:null};
    function View({value}){if(value&&blocked)throw wait;useLayoutEffect(()=>{committedValue=value;},[value]);return null;}
    function Harness(){
      const [localDraft,setDraft]=useState(null),[value,setPresentation]=useState(null);
      const [pub]=useState(()=>createAutomaticPublisher({readContext:()=>publication.current,setPresentation,transition:startTransition}));publisher=pub;
      useLayoutEffect(()=>{commitCount++;acceptance.current={origin,historyIndex:null};publication.current=localDraft?{...context,sequence:localDraft.sequence,revision:localDraft.sequenceRevision?.id||'initial'}:context;pub.reconcileContext();});
      submit=next=>batchInvalidation?acceptEditorDraft({origin,committed:acceptance.current,currentWork:work,draft:next,publisher:pub,setDraft}):setDraft(next);
      return React.createElement(Suspense,{fallback:null},React.createElement(View,{value}));
    }
    try{
      await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
      await act(async()=>root.render(React.createElement(Harness)));await act(async()=>publisher.publish(result,'ready'));
      const before=commitCount;await act(async()=>submit(draft));assert.equal(commitCount-before,batchInvalidation?1:2,batchInvalidation?'same-event invalidation batches the clear':'original raw draft publication requires the layout-effect clear commit');assert.equal(committedValue,null);
      assert.equal(publisher.getLatest('A'),result);assert.equal(publisher.getActive('A'),null);
      const evidenceContext={sourceData:work.state,state:work.state,historyIndex:null,draftPending:true,workspaceId:'A',analyses:[],evidenceTracks:[],hasEvidenceIntent:false};
      const captured=captureAutomaticEvidence(publisher,'A',evidenceContext,{state:work.state,wideTrackView:false});
      assert.equal(captured.automatic,result);assert.equal(captured.evidence.tracks.length,0);
      blocked=false;await act(async()=>release());assert.equal(committedValue,null);
    }finally{await act(async()=>root.unmount());}
  }
});
