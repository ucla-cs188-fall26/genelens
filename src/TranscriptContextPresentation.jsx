import React,{useLayoutEffect,useMemo,useRef} from 'react';
import {Html} from './ScenePresentationContext.jsx';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {transcriptDisplayLabel,transcriptSourceIdentity} from '../shared/transcript-display.js';
import {transcriptContextParts} from '../shared/transcript-context.js';
import {geneWindowContext} from '../shared/gene-annotation.js';
import {useTranscriptAuthority} from './use-transcript-authority.js';
import {useTranscriptContextLayout} from './use-transcript-context-layout.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';

function ModelSection({model,parts,authority,min,max,strand}){
 const ref=useAutomaticDOMGate(model[AUTOMATIC_PRESENTATION_GATE]);
 return <section ref={ref} data-transcript-model={transcriptSourceIdentity(model)} style={{borderTop:'1px solid #626b77',padding:'8px 0'}}><button type="button" onClick={event=>{event.stopPropagation();authority.model(model,{zoom:event.ctrlKey===true});}} style={{whiteSpace:'normal',textAlign:'left',fontSize:14,color:'#ecedf0',background:'#273d35',border:'1px solid #779f8f',padding:'5px 7px',maxWidth:'100%'}}>{transcriptDisplayLabel(model)} {['+','-'].includes(model.strand)?model.strand===strand?'→':'←':''} · CDS thick / UTR thin · {geneWindowContext(model,min,max)}</button><p style={{margin:'5px 0'}}>Source strand {model.strand||'.'} · {parts.length} intersecting transcript parts · {Math.min(128,parts.length)} geometry boxes · {Math.max(0,parts.length-128)} parts without boxes.</p><OverflowChoice records={parts} label={`parts of ${transcriptDisplayLabel(model)} (${parts.length})`} onSelect={authority.part}/></section>;
}
export default function TranscriptContextPresentation({models,displayed,min,max,strand='+',scope,canInspect,onSelect,channel,geneView=false}){
 const root=useRef(),authority=useTranscriptAuthority({models,scope,canInspect,onSelect}),sections=useMemo(()=>displayed.map(model=>({model,parts:transcriptContextParts(model).filter(part=>part.end>min&&part.start<max)})),[displayed,min,max]),contentKey=sections.map(({model,parts})=>`${transcriptDisplayLabel(model)}:${parts.length}:${model.strand}`).join('|'),layout=useTranscriptContextLayout({root,scope,contentKey,geneView});
 const counts=useMemo(()=>({external:true,models:models.length,displayedModels:displayed.length,parts:models.reduce((n,model)=>n+transcriptContextParts(model).filter(part=>part.end>min&&part.start<max).length,0),geometryParts:sections.reduce((n,item)=>n+Math.min(128,item.parts.length),0)}),[models,displayed.length,sections,min,max]);
 useLayoutEffect(()=>{channel?.claim(authority.token);return()=>channel?.release(authority.token);},[channel,authority.token]);
 useLayoutEffect(()=>{if(layout.ready&&authority.owns())channel?.publish(authority.token,models.length&&layout.external?counts:null);},[channel,authority.token,layout.ready,layout.external,counts,models.length]);
 return <group ref={root}>{models.length>0&&!layout.external&&<Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} style={{pointerEvents:'none'}}><details ref={layout.panelRef} className="scene-transcript-context" open style={{position:'absolute',left:layout.left,top:layout.top,width:layout.width,maxWidth:'calc(100% - 24px)',maxHeight:layout.maxHeight,overflow:'auto',boxSizing:'border-box',padding:10,pointerEvents:'auto',fontSize:14,lineHeight:1.45,color:'#ecedf0',background:'#292e36',border:'1px solid #8996a6',borderRadius:6}}><summary>{models.length} transcript models overlap the current locus · {displayed.length} geometry models</summary><p>Loaded annotation, not recomputed by DNA edits. Geometry limits are not absent parts. Ordinary inspection does not frame; Ctrl or the inspected card's Focus deliberately frames verified source coordinates.</p>{models.length>1&&<OverflowChoice records={models} label={`transcript models (${models.length})`} recordLabel={transcriptDisplayLabel} onSelect={authority.model}/>} {sections.map(({model,parts})=><ModelSection key={transcriptSourceIdentity(model)} model={model} parts={parts} authority={authority} min={min} max={max} strand={strand}/>)}</details></Html>}</group>;
}
