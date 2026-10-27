import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act,useMemo} from 'react';
import {createRoot} from '@react-three/fiber';
import {initialState} from '../shared/model.js';
import {useOwnedWorkspaceCanonical} from '../src/use-owned-workspace-canonical.js';
import {useOwnedTranscriptPresentation} from '../src/use-owned-transcript-presentation.js';

const source=await readFile(new URL('../src/App.jsx',import.meta.url),'utf8'),start=source.indexOf('  const fundedOverviewSource='),end=source.indexOf('  const transcriptPresentation=',start);assert.ok(start>=0&&end>start);
const names=['useMemo','useOwnedWorkspaceCanonical','useOwnedTranscriptPresentation','sceneLevel','historyIndex','draftPending','state','sourceData','work','publicationOwner','matchingOverview','overviewPublicationScope','wideTrackView','referenceCatalog','referenceAuthority','referenceIntent','evidence','trackData','automaticResult','sceneState','stream','shownView','selected','transcriptContextModels'];
const actual=new Function(...names,source.slice(start,end)+';return {groups:fundedReferenceTrackGroups,canonical:canonicalTranscripts,preparation:preparedTranscripts,fundedTranscriptOrigin};');

test('actual anonymous and disabled App source intents stay inert through changing waiting-track metadata',async()=>{
 const prior=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;const root=createRoot({width:20,height:20}),state=initialState(),authority={isCurrent:()=>false},intent={isCurrent:()=>false},publicationOwner={readSupport:()=>null};let renders=0,value;
 function Probe({tick=0,work=null}){
  renders++;const context={useMemo,useOwnedWorkspaceCanonical,useOwnedTranscriptPresentation,sceneLevel:'sequence',historyIndex:null,draftPending:false,state,sourceData:{...state,tracks:[]},work,publicationOwner,matchingOverview:null,overviewPublicationScope:null,wideTrackView:false,referenceCatalog:{status:'waiting'},referenceAuthority:authority,referenceIntent:intent,evidence:{contextTracks:[],tracks:[],hasIntent:false},trackData:{tracks:[]},automaticResult:null,sceneState:{analyses:[]},stream:null,shownView:{center:2,span:4,geneView:false},selected:null,transcriptContextModels:()=>[]};
  value=actual(...names.map(name=>context[name]));return null;
 }
 try{await root.configure({gl:{domElement:{},render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});await act(async()=>root.render(React.createElement(Probe,{})));assert.ok(renders<8,'disabled layout must not recursively publish a fresh unavailable owner');const groups=value.groups,canonical=value.canonical;
  for(let tick=1;tick<=4;tick++){await act(async()=>root.render(React.createElement(Probe,{tick,work:tick%2?{id:'unowned',state}:null})));assert.equal(value.groups,groups);assert.equal(value.canonical,canonical);assert.equal(value.canonical.sourceAdmitted,false);assert.equal(value.canonical.status,'unavailable');assert.equal(value.fundedTranscriptOrigin,false);}assert.ok(renders<12);
 }finally{await act(async()=>root.unmount());if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
});
