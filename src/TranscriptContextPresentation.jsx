import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {Html} from './ScenePresentationContext.jsx';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {transcriptDisplayLabel,transcriptDisplayIdentity,transcriptSourceIdentity} from '../shared/transcript-display.js';
import {geneWindowContext} from '../shared/gene-annotation.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';
import {useTranscriptContextLayout} from './use-transcript-context-layout.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {combinedPresentationGate} from '../shared/combined-presentation-gate.js';
import {useStagedTranscriptParts} from './use-staged-transcript-parts.js';
import TranscriptContextHelp from './TranscriptContextHelp.jsx';

function ModelSection({model,parts,status,modelReady,authority,min,max,strand,projectionGateFor}){
 const gate=useMemo(()=>combinedPresentationGate(model[AUTOMATIC_PRESENTATION_GATE],projectionGateFor?.(model)),[model,projectionGateFor]),ref=useAutomaticDOMGate(gate);
 return <section ref={ref} data-transcript-model={transcriptSourceIdentity(model)} style={{borderTop:'1px solid #626b77',padding:'8px 0'}}><button type="button" disabled={!modelReady} onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();authority.model(model,{zoom:framingActivation(event)});}} style={{whiteSpace:'normal',textAlign:'left',fontSize:14,color:'#ecedf0',background:'#273d35',border:'1px solid #779f8f',padding:'5px 7px',maxWidth:'100%'}}>{transcriptDisplayLabel(model)} {['+','-'].includes(model.strand)?model.strand===strand?'→':'←':''} · CDS thick / UTR thin · {geneWindowContext(model,min,max)}</button>{status==='ready'?<><p style={{margin:'5px 0'}}>Source strand {model.strand||'.'} · {parts.length} intersecting transcript parts · {Math.min(128,parts.length)} geometry boxes · {Math.max(0,parts.length-128)} parts without boxes.</p><OverflowChoice records={parts} label={`parts of ${transcriptDisplayLabel(model)} (${parts.length})`} onSelect={authority.part}/></>:<p role="status">Transcript parts: {status}. Missing counts do not establish absent annotation.</p>}</section>;
}
export default function TranscriptContextPresentation(props){return props.models.length?<MountedTranscriptContextPresentation {...props}/>:null;}
function MountedTranscriptContextPresentation({models,displayed,min,max,strand='+',scope,canInspect,onSelect,channel,geneView=false,projectionGateFor,preparation:providedPreparation,sourceOwner,sourceModels,isCurrent,scheduler,workQuantum}){
 const local=useStagedTranscriptParts({scope,sourceOwner,sourceModels,models,displayed,min,max,isCurrent,scheduler,workQuantum,enabled:providedPreparation===undefined}),preparation=providedPreparation===undefined?local:providedPreparation;
 let modelReady=false;try{modelReady=preparation?.isCurrent()===true;}catch{}
 const status=preparation?.status==='unavailable'?'unavailable':'pending';
 const root=useRef(),select=(record,options)=>onSelect(geneView&&models.includes(record)?{...record,kind:'Gene structure',description:`Transcript ${transcriptDisplayIdentity(record)}. Thick CDS and thin UTR parts use declared coding bounds; outlined exons have unknown or noncoding status. Connecting line represents introns. If exon metadata is unavailable, only gene boundaries are shown.`}:record,options),authority=useTranscriptAuthority({models,scope,canInspect,onSelect:select,projectionGateFor,preparation});
 const sections=useMemo(()=>displayed.map(model=>modelReady&&preparation?.sectionFor?preparation.sectionFor(model):{model,parts:[],status}),[displayed,modelReady,preparation,status]);
 const contentKey=sections.map(({model,parts,status})=>`${transcriptDisplayLabel(model)}:${status==='ready'?parts.length:status}:${model.strand}`).join('|'),layout=useTranscriptContextLayout({root,scope,contentKey,geneView});
 const counts=useMemo(()=>modelReady&&preparation?.counts&&sections.every(section=>section.status==='ready')?{external:true,models:models.length,displayedModels:displayed.length,parts:preparation.counts.parts,geometryParts:sections.reduce((n,item)=>n+Math.min(128,item.parts.length),0)}:{external:true,schema:'biolens-transcript-preparation/1',state:status,models:models.length,displayedModels:displayed.length,parts:null,geometryParts:null},[models,displayed.length,modelReady,preparation,sections,status]);
 useLayoutEffect(()=>{channel?.claim(authority.token);return()=>channel?.release(authority.token);},[channel,authority.token]);
 useLayoutEffect(()=>{if(layout.ready&&authority.owns()){if(models.length&&layout.external)channel?.publish(authority.token,counts,preparation??undefined);else channel?.publish(authority.token,null);}},[channel,authority.token,layout.ready,layout.external,counts,models.length,preparation]);
 return <group ref={root}>{models.length>0&&!layout.external&&<Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} style={{pointerEvents:'none'}}>
  <details ref={layout.panelRef} className="scene-transcript-context" data-genome-input-owner="transcript-controls" open style={{position:'absolute',left:layout.left,top:layout.top,width:layout.width,maxWidth:'calc(100% - 24px)',maxHeight:layout.maxHeight,overflow:'auto',overscrollBehavior:'contain',scrollbarGutter:'stable',boxSizing:'border-box',padding:8,pointerEvents:'auto',fontSize:14,lineHeight:1.45,color:'var(--panel-text,#ecedf0)',background:'var(--panel-surface,#292e36)',border:'1px solid var(--panel-border,#8996a6)',borderRadius:6}}>
   <summary>{models.length} transcript annotations · {displayed.length} selected for 3D</summary>
   {counts.parts===null&&<p role="status" style={{margin:'6px 0'}}>Transcript part counts: {status}.</p>}
   <p style={{margin:'4px 0'}}>Inspect without moving the camera.</p>
   {models.length>1&&<OverflowChoice disabled={!modelReady} records={models} label={`transcript models (${models.length})`} recordLabel={transcriptDisplayLabel} onSelect={authority.model}/>}
   <TranscriptContextHelp models={models.length} displayedModels={displayed.length} parts={counts.parts} geometryParts={counts.geometryParts} state={status}/>
   {sections.map(({model,parts,status})=><ModelSection key={transcriptSourceIdentity(model)} model={model} parts={parts} status={status} modelReady={modelReady} authority={authority} projectionGateFor={projectionGateFor} min={min} max={max} strand={strand}/>)}
  </details>
 </Html>}</group>;
}
