import {automaticMotifPresentationColor,isGeneratedAutomaticMotifTrack,AUTOMATIC_MOTIF_OUTLINE} from '../shared/automatic-motif-presentation.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import {selectionEdgeVector,boundedSelectionPan} from '../shared/selection-edge-pan.js';
import {useSelectionEdgePan} from './use-selection-edge-pan.js';
import {useGenomicGesturePreview} from './use-genomic-selection-gesture.js';
import {genomicScreenTransform} from '../shared/genomic-screen-transform.js';
import {useTrackNavigation} from './use-track-navigation.js';
import React, { useRef, useMemo,useEffect,useLayoutEffect,useInsertionEffect,useState } from "react";
import { BASE_COLORS, complement } from "../shared/model.js";
import { isSignalTrack, projectSignal, normalizedSignal, signalScaleLabel } from "./track-projection.js";
import {geneExons,geneWindowContext} from "../shared/gene-annotation.js";
import { annotationFragments } from './scene-targets.js';
import { evidenceCoverageLabel } from '../shared/evidence.js';
import {evidenceCoordinateLabel} from '../shared/evidence-boundary.js';
import {primerPresentationColor} from '../shared/primer-pair-selection.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent} from '../shared/automatic-scene-gate.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {transcriptDisplayLabel,transcriptSourceIdentity} from '../shared/transcript-display.js';
import {recordReferenceAnchor} from '../shared/record-reference-anchor.js';
import {createSequenceBaseLookup,referenceCoordinateAvailable} from '../shared/sequence-navigation.js';
import {projectIntendedPresentation} from '../shared/edit-presentation-projection.js';
import {IntendedWorkingContext} from './IntendedWorkingContext.js';
import {TrackEditPreview,editPreviewLabel} from './TrackEditPreview.js';
import {useStagedTrackProjection} from './use-staged-track-projection.js';
import {bindSelectedEvidenceRecord} from '../shared/evidence-selected-source.js';
function GatedTrackRow({track,children}){
  const gate=track[AUTOMATIC_PRESENTATION_GATE],ref=useAutomaticDOMGate(gate);
  const guard=event=>{if(!automaticGateCurrent(gate)){event.stopPropagation();event.preventDefault();}};
  return <g ref={ref} role="group" aria-label={track.label||track.id} onClickCapture={guard} onKeyDownCapture={guard} onPointerOverCapture={guard} onPointerOutCapture={guard}>{children}</g>;
}
function ExonOmissionDetails({track,items,onSelect}){
  const gate=track[AUTOMATIC_PRESENTATION_GATE],ref=useAutomaticDOMGate(gate);
  const omitted=items.reduce((total,item)=>total+item.count-128,0);
  return <details ref={ref} className="exon-omission-details" open>
    <summary>{track.label||track.id}: {omitted} omitted in-view exon boxes across {items.length} gene/transcript record{items.length===1?'':'s'}</summary>
    <p>Source track {track.id} · {track.source||'source not supplied'} · version {declaredSourceVersion(track)??'not supplied'}</p>
    <p>Display budget only, not absent exons. Inspect an original gene for all source intervals.</p>
    <ul style={{maxHeight:220,overflowY:'auto',overflowWrap:'anywhere'}}>{items.map(({feature,count})=>{const anchor=recordReferenceAnchor(feature);return <li key={transcriptSourceIdentity(feature)}>
      <button type="button" onPointerDown={event=>event.stopPropagation()} onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();if(automaticGateCurrent(gate))onSelect(bindSelectedEvidenceRecord({...feature,kind:track.kind,track:track.id,url:track.url},track),{zoom:framingActivation(event)});}} onKeyDown={event=>event.stopPropagation()}>
        {transcriptDisplayLabel({...feature,track:feature.track||track.id})} · {anchor?`${anchor.assembly} ${anchor.contig}:${anchor.start+1}–${anchor.end} (source interval)`:`${feature.start+1}–${feature.end} (display interval)`}: {count} in-view exons · 128 displayed · {count-128} omitted
      </button>
    </li>;})}</ul>
  </details>;
}
export const TRACK_COLORS = {
  genes: "#66dfb1",
  acetylation: "#d2a5fa",
  methylation: "#f3b776",
  conservation: "#71baf5",
  custom: "#b4bece",
};
function SequenceTracks({
  workspaceId,
  userId,
  historyIndex=null,
  readOnly=false,
  interactionMode='inspect',
  strand='+',
  state,
  view,
  data,
  onSelect,
  onHover,
  onRange,
  selectedRange,
  peers,
  onZoom,
  onNavigateView,
  graphicalSelection,
  sequenceLabel,
  intendedEdit,
  projectionScheduler,
}) {
  const {scene:editProjection,context:intendedContext}=useMemo(()=>projectIntendedPresentation(intendedEdit||{},state),[intendedEdit,state]);
  const editLabel=editPreviewLabel(editProjection);
  const scroll=useRef(),gesturePreview=useGenomicGesturePreview(graphicalSelection),suppressClick=useRef(false);
  const min = view.center - view.span / 2,
    max = view.center + view.span / 2,
    anchor = useRef(null),
    width = 1000,
    left = 144,
    right = 980,
    w = right - left,
    axis=genomicScreenTransform({view,strand,left,right}),x=axis.x,interval=axis.interval;
  // A drag is owned by the biological source, not by its screen coordinates.
  // Replace the token synchronously on render so retained callbacks and ABA
  // transitions cannot revive an offset captured from another document/revision.
  const ownerRef=useRef(null);
  const [dragNotice,setDragNotice]=useState('');
  const context=[workspaceId,userId,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,declaredSourceVersion(state),historyIndex,readOnly,strand,interactionMode,!!state.browsingReference,data?.genome,data?.chrom,data?.start,data?.sequence,declaredSourceVersion(data||{})];
  if(!ownerRef.current||context.some((value,index)=>!Object.is(value,ownerRef.current.context[index])))ownerRef.current={context};
  const owner=ownerRef.current;
  // Coordinate navigation survives new tiles from the SAME biological source;
  // graphical range ownership below retains its separate original admission.
  const navigationOwner=useMemo(()=>({}),[workspaceId,userId,historyIndex,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision?.id,declaredSourceVersion(state),!!state.browsingReference,strand]),committedNavigation=useRef(null);
  useInsertionEffect(()=>{committedNavigation.current=navigationOwner;return()=>{if(committedNavigation.current===navigationOwner)committedNavigation.current=null;};},[navigationOwner]);
  const navigation=useTrackNavigation({elementRef:scroll,owner:navigationOwner,isCurrent:()=>committedNavigation.current===navigationOwner,view,state,range:selectedRange,strand,onNavigateView,onZoom});
  const workingGestureOwner=useMemo(()=>({}),[navigationOwner,readOnly,interactionMode]),workingGesture=useRef(null),trackView=useRef(null);
  useInsertionEffect(()=>{const record={owner:workingGestureOwner,axis,view};workingGesture.current=record;trackView.current=record;return()=>{if(workingGesture.current===record)workingGesture.current=null;if(trackView.current===record)trackView.current=null;};});
  const selectionEdge=useSelectionEdgePan({owner:workingGestureOwner,isActive:ticket=>workingGesture.current?.owner===workingGestureOwner&&anchor.current?.ticket===ticket&&graphicalSelection?.isCurrent(ticket)===true&&graphicalSelection.getSnapshot().moved===true,
    readStep:(contact,elapsed)=>{if(typeof onNavigateView!=='function')return null;const current=trackView.current,box=contact.element?.getBoundingClientRect();if(!current||!box?.width)return null;const rectangle={left:box.left+box.width*.144,top:box.top,width:box.width*.836,height:box.height},vector=selectionEdgeVector({rectangle,pointer:contact,elapsed,axes:'x'});if(!vector)return null;const displayed=genomicScreenTransform({view:current.view,strand,left:rectangle.left,right:rectangle.left+rectangle.width}),delta=displayed.coordinateAt(contact.x+vector.x)-displayed.coordinateAt(contact.x),next=boundedSelectionPan(current.view,delta,{start:state.start,end:state.start+state.sequence.length});return next?{before:current.view,next}:null;},
    onStep:step=>onNavigateView(step.next,{preserveSceneLevel:true}),stepSettled:step=>{const current=trackView.current?.view;return !!current&&(current.center!==step.before.center||current.span!==step.before.span);},onReproject:contact=>publishRange({pointerId:contact.pointerId,clientX:contact.x,clientY:contact.y,currentTarget:contact.element}),onUnavailable:reason=>setDragNotice(reason)});
  const retire=(pointerId,expectedOwner)=>{
    const drag=anchor.current;
    if(!drag||pointerId!==undefined&&drag.pointerId!==pointerId||expectedOwner&&drag.owner!==expectedOwner)return;
    anchor.current=null;
    selectionEdge.stop();
    if(drag.ticket)graphicalSelection?.cancel();
    if(drag.element.hasPointerCapture?.(drag.pointerId))drag.element.releasePointerCapture(drag.pointerId);
  };
  useLayoutEffect(()=>{
    ownerRef.current=owner;
    if(anchor.current&&!anchor.current.ticket&&anchor.current.owner!==owner){retire();setDragNotice('Selection source changed; drag cancelled. No highlight placed.');}
    return()=>{if(anchor.current?.owner===owner&&ownerRef.current!==owner)setDragNotice('Selection source changed; drag cancelled. No highlight placed.');retire(undefined,owner);if(ownerRef.current===owner)ownerRef.current=null;};
  },[owner]);
  useLayoutEffect(()=>()=>retire(undefined,workingGestureOwner),[workingGestureOwner]);
  useEffect(()=>{
    const blur=()=>retire();
    if(typeof window==='undefined')return;
    window.addEventListener('blur',blur);
    return()=>{window.removeEventListener('blur',blur);retire();};
  },[]);
  const projectionOwner=useMemo(()=>Object.freeze({}),context);
  const projection=useStagedTrackProjection({tracks:data?.tracks,min,max,owner:projectionOwner,scheduler:projectionScheduler});
  const projectedTracks=projection.projections;
  const maxima=useMemo(()=>new Map([...projectedTracks].map(([id,value])=>[id,value.maximum])),[projectedTracks]);
  const projectionFor=track=>projectedTracks.get(track.id)||{signal:isSignalTrack(track),visible:[],displayed:[],overflow:0};
  const exonLists=new Map();
  const displayedGeneExons=track=>{
    const trackProjection=projectionFor(track);
    if(!exonLists.has(track))exonLists.set(track,new Map(trackProjection.displayed.filter(feature=>feature.geometry!=='summary').map(feature=>[feature,geneExons(feature).filter(exon=>exon.end>min&&exon.start<max)])));
    return exonLists.get(track);
  };
  const rows = (data?.tracks || []).filter(
      (t) => state.overlays[t.kind] !== false && state.overlays[t.id] !== false,
    ),
    baseVisible = view.span <= 140,
    top = 62,
    rowHeight = 27,
    height = top + (rows.length + 2) * rowHeight;
  const point = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.floor(trackView.current?.axis.coordinateAt((e.clientX-rect.left)/rect.width*width)??NaN);
  };
  const workingAt=p=>!state.browsingReference&&p>=state.start&&p<state.start+state.sequence.length;
  const referenceAt=p=>referenceCoordinateAvailable(p,state,data,{actorId:userId});
  const sourceAt=p=>workingAt(p)?'project':referenceAt(p)?'reference':null;
  const lookupBase=useMemo(()=>createSequenceBaseLookup(state,data,{actorId:userId}),[userId,state.genome,state.chrom,state.start,state.sequence,state.browsingReference,data?.genome,data?.chrom,data?.start,data?.end,data?.sequence,data?.sequenceStatus,data?.sequenceError,data?.chromosomeSize,data?.referenceCoverage]);
  const workingVisible=!state.browsingReference&&state.sequence.length&&Math.max(min,state.start)<Math.min(max,state.start+state.sequence.length);
  const referenceFlanks=[Math.ceil(min),Math.ceil(max)-1].some(p=>referenceAt(p)&&!workingAt(p));
  const publishRange = (event, final = false) => {
    const drag=anchor.current;
    if(!drag||drag.pointerId!==event.pointerId)return;
    if(drag.ticket&&workingGesture.current?.owner!==drag.owner){retire(event.pointerId);return;}
    if(!drag.ticket&&ownerRef.current!==owner)return;
    if(!drag.ticket&&drag.owner!==owner){retire(event.pointerId);return;}
    const endpoint=point(event);
    if(drag.ticket){const input={coordinate:Math.max(0,Math.min(state.sequence.length-1,endpoint-state.start)),clientX:event.clientX,clientY:event.clientY};if(final){const result=graphicalSelection.finish(drag.ticket,input);suppressClick.current=result?.handled||result?.status!=='click';selectionEdge.stop();}else{graphicalSelection.move(drag.ticket,input);selectionEdge.update(event,drag.ticket);}return;}
    const start=Math.min(drag.coordinate,endpoint),end=Math.max(drag.coordinate,endpoint)+1;
    const crossesWorking=drag.domain==='reference'&&!state.browsingReference&&state.sequence.length&&start<state.start+state.sequence.length&&end>state.start;
    if(sourceAt(endpoint)!==drag.domain||crossesWorking){setDragNotice('Selection crosses working DNA and reference boundaries; no highlight placed. Select within one source.');return;}
    if(drag.domain==='reference'){
      setDragNotice('Reference interval inspection only — no highlight placed.');
      if(final)onSelect({kind:'Reference interval',domain:'reference',name:'Reference interval (inspection only)',genome:data.genome,chrom:data.chrom,start,end,source:data.source,sourceVersion:declaredSourceVersion(data),description:'Read-only reference interval inspection. Working DNA and annotations are unchanged.'});
      return;
    }
    setDragNotice(readOnly||historyIndex!==null?'Read-only sequence selection — no highlight placed.':'');
    onRange({ start: start-state.start, end: end-state.start }, final&&!readOnly&&historyIndex===null&&!state.browsingReference);
  };
  return (
    <div className="track-scroll" ref={scroll} tabIndex={0} role="region" aria-label="2D genome tracks">
      {navigation.notice&&<p role="status">{navigation.notice}</p>}
      {dragNotice&&<div role="status" className="track-drag-status">{dragNotice}</div>}
      {editLabel&&<p className="edit-preview-status" aria-live="off" style={{fontSize:12,pointerEvents:'none'}}>{editLabel}</p>}
      <IntendedWorkingContext context={intendedContext}/>
      <svg
        onClickCapture={event=>{if(suppressClick.current){suppressClick.current=false;event.preventDefault();event.stopPropagation();}}}
        className="sequence-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="DNA sequence and UCSC annotation tracks"
        onPointerDown={(e) => {
          const coordinate=point(e),domain=sourceAt(coordinate);
          if (ownerRef.current===owner&&!anchor.current&&e.button === 0 && !e.ctrlKey && !e.metaKey && e.target.dataset.base && domain) {
            e.preventDefault();
            const ticket=graphicalSelection&&domain==='project'&&interactionMode!=='highlight'?graphicalSelection.begin({coordinate:coordinate-state.start,clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey,additive:e.altKey&&!e.ctrlKey&&!e.metaKey,surface:{owner:workingGestureOwner,current:expected=>workingGesture.current?.owner===expected}}):null;
            if(graphicalSelection&&domain==='project'&&interactionMode!=='highlight'&&!ticket)return;
            suppressClick.current=false;anchor.current = {coordinate,domain,ticket,pointerId:e.pointerId,owner:ticket?workingGestureOwner:owner,element:e.currentTarget};
            e.currentTarget.setPointerCapture(e.pointerId);
            publishRange(e);
          }
        }}
        onPointerMove={(e) => publishRange(e)}
        onPointerCancel={e => {if(anchor.current?.ticket?workingGesture.current?.owner===workingGestureOwner:ownerRef.current===owner)retire(e.pointerId,anchor.current?.ticket?workingGestureOwner:owner);}}
        onLostPointerCapture={e => {if(anchor.current?.ticket?workingGesture.current?.owner===workingGestureOwner:ownerRef.current===owner)retire(e.pointerId,anchor.current?.ticket?workingGestureOwner:owner);}}
        onPointerUp={(e) => {
          if (ownerRef.current===owner&&anchor.current?.pointerId===e.pointerId) {
            publishRange(e, true);
            retire(e.pointerId);
          }
        }}
      >
        <rect width={width} height={height} fill="#0d171d" rx="8" />
        {Array.from({ length: 7 }, (_, i) => {
          const p = min + (i * view.span) / 6;
          return (
            <g key={i}>
              <line
                x1={x(p)}
                x2={x(p)}
                y1="28"
                y2={height - 10}
                stroke="#1e2b34"
                strokeDasharray="3 5"
              />
              <text
                x={x(p)}
                y="19"
                textAnchor="middle"
                fill="#8596a6"
                fontSize="11"
              >
                {Math.max(1, Math.round(p) + 1).toLocaleString()}
              </text>
            </g>
          );
        })}
        <text x="14" y="45" className="svg-label">
          {sequenceLabel || (baseVisible ? (workingVisible?(referenceFlanks?'Working DNA + reference flanks (inspection only outside)':'Working DNA'):(referenceFlanks?'Reference DNA (inspection only)':'Sequence not loaded — coordinate scaffold')) : "Sequence interval")}
        </text>
        {(gesturePreview.active?gesturePreview.intervals:state.selection?.kind === "interval-set" ? state.selection.intervals : [selectedRange]).filter(r => r?.end > r?.start && r.end + state.start > min && r.start + state.start < max).map((r, index) =>
          <rect key={index} x={interval(r.start+state.start,r.end+state.start).x} y="32"
            width={interval(r.start+state.start,r.end+state.start).width}
            height="19" fill="#f6bd60" fillOpacity=".28" stroke="#f6bd60" strokeWidth=".7" pointerEvents="none" />)}
        {baseVisible ? (
          Array.from({ length: Math.ceil(view.span) }, (_, i) => {
            const p = Math.ceil(min) + i,
              readiness=lookupBase(p),b=readiness.base,displayBase=b&&(strand==='-'?complement(b):b);
            return (
              <text
                data-base="true"
                key={p}
                x={x(p + 0.5)}
                y="47"
                textAnchor="middle"
                data-sequence-status={readiness.status}
                aria-label={!b?`${readiness.status} sequence at base ${p+1}`:undefined}
                fill={b?BASE_COLORS[displayBase]:'#8596a6'}
                fontFamily="monospace"
                fontSize={view.span < 75 ? 13 : 10}
                onPointerOver={!b?undefined:() => readiness.isCurrent?.()===false?undefined:
                  onHover({
                    name: `${displayBase} · ${complement(displayBase)}`,
                    kind: "Base pair",
                    start: p,
                    end: p + 1,
                  })
                }
                onPointerOut={() => onHover(null)}
                onClick={!b?undefined:event => readiness.isCurrent?.()===false?undefined:
                  onSelect({ name: displayBase, kind: "Base pair", start: p, end: p + 1,
                    ...(strand==='-'?{description:`Reverse-complement display of canonical source base ${b}. Canonical interval is unchanged.`}:{}),
                    domain:sourceAt(p)||'unresolved',genome:workingAt(p)?state.genome:data.genome,chrom:workingAt(p)?state.chrom:data.chrom,
                    ...(sourceAt(p)==='reference'?{anchor:{domain:'reference',kind:'interval',assembly:data.genome,contig:data.chrom,start:p,end:p+1}}:{})
                  },{zoom:framingActivation(event)})
                }
              >
                {displayBase??'·'}
              </text>
            );
          })
        ) : (
          <>
            <rect x={left} y="35" width={w} height="13" fill="#17352f" rx="3" />
            <text x={left + 10} y="45" fill="#83af9f" fontSize="10">
              Zoom to ≤140 bp to read individual bases
            </text>
          </>
        )}
        <TrackEditPreview projection={editProjection} view={view} strand={strand}/>
        {rows.map((t, row) => {
          const { signal, visible, displayed, overflow } = projectionFor(t);
          const featureViews=displayed.map(f=>{
            const geometry=interval(f.start,f.end),fx=geometry.x,fw=Math.max(2,geometry.width);
            const description=t.kind === "methylation" && /epic|illumina|450k|27k|probe/i.test(`${t.id} ${t.label || ""}`) ? "Array probe location, not measured methylation. Any BED score is track metadata, not a methylation beta value." : f.description;
            return {feature:f,fx,fw,geneHitWidth:Math.min(right-fx,Math.max(fw,fw>65?240:fw)),
              title:`${f.name||f.id||'Evidence record'} · ${t.label||t.id} · ${state.chrom}:${evidenceCoordinateLabel(f,t.viewportCoverage?.sourceEnd)}${signal?` · value ${f.value??'unavailable'}${t.units?` ${t.units}`:''}`:''}${t.source?` · ${t.source}`:''}${f.description?` · ${f.description}`:''}${t.kind==='genes'?` · ${f.name} · ${geneWindowContext(f,min,max)}`:''}`,
              select:event=>!secondaryPointerActivation(event)&&projection.isCurrent()&&onSelect(bindSelectedEvidenceRecord({...f,kind:t.kind,track:t.id,url:t.url,description},t),{zoom:framingActivation(event)}),
              keyboardSelect:event=>!secondaryPointerActivation(event)&&projection.isCurrent()&&onSelect(bindSelectedEvidenceRecord({...f,kind:t.kind,track:t.id,url:t.url},t),{zoom:framingActivation(event)}),
              hover:()=>projection.isCurrent()&&onHover({...f,kind:t.kind,track:t.id,description}),
              unhover:()=>projection.isCurrent()&&onHover(null)};
          });
          return (
          <GatedTrackRow key={t.id} track={t}>
            {projection.status!=='ready'&&<text data-projection-status={projection.status} role="status" x={left+10} y={top+row*rowHeight+12} fill="#8dabb9" fontSize="10">{projection.status==='failed'?`Viewport evidence unavailable: ${projection.reason}`:'Preparing viewport evidence — source observations retained'}</text>}
            {signal&&projection.status==='ready'&&<text x={left} y={top+row*rowHeight+26} fill="#8dabb9" fontSize="10">{signalScaleLabel(t,maxima.get(t.id))} · {t.units||'units not supplied'} · baseline 0</text>}
            <text x="14" y={top + row * rowHeight + 12} className="svg-label">
              {t.kind === "methylation" && /epic|illumina|450k|27k|probe/i.test(`${t.id} ${t.label || ""}`) ? "Methylation array probes" : t.label || t.kind}
            </text>
            <line
              x1={left}
              x2={right}
              y1={top + row * rowHeight + (signal?12:18)}
              y2={top + row * rowHeight + (signal?12:18)}
              stroke="#22323c"
            />
            {t.kind==='genes'&&featureViews.filter(({feature})=>feature.geometry!=='summary').map(({feature:f,fx,geneHitWidth,select,keyboardSelect,hover,unhover,title},i)=><rect key={`gene-hit:${f.id||i}`} className="track-feature gene-hit-target" role="button" tabIndex="0" aria-label={`${f.name||t.label||t.kind}: ${evidenceCoordinateLabel(f,t.viewportCoverage?.sourceEnd)}`} data-kind={t.kind} data-gene-hit-target="true" data-feature-id={f.id} x={fx} y={top+row*rowHeight+3} width={geneHitWidth} height={24} fill="transparent" pointerEvents="all" onClick={select} onKeyDown={event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();keyboardSelect(event);}}} onPointerOver={hover} onPointerOut={unhover}><title>{title}</title></rect>)}
            {featureViews
              .map(({feature:f,fx,fw,geneHitWidth,select,keyboardSelect,hover,unhover,title}, i) => {
                const value = signal ? normalizedSignal(f.value,maxima.get(t.id),t) : 1,
                  y = top + row * rowHeight;
                const exons=t.kind==='genes'&&f.geometry!=='summary'?displayedGeneExons(t).get(f)||[]:[];
                const geneLabel=t.kind==='genes'?`${f.name} · ${geneWindowContext(f,min,max)}`:null;
                const exactGene=t.kind==='genes'&&f.geometry!=='summary';
                return (
                  <g
                    key={f.id||i}
                    className="track-feature"
                    role={exactGene?undefined:'button'} tabIndex={exactGene?undefined:'0'} aria-label={exactGene?undefined:`${f.name||t.label||t.kind}: ${evidenceCoordinateLabel(f,t.viewportCoverage?.sourceEnd)}${signal?`, value ${f.value??'unavailable'}`:''}`}
                    onKeyDown={exactGene?undefined:event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();keyboardSelect(event);}}}
                    data-kind={t.kind}
                    onPointerOver={hover}
                    onPointerOut={unhover}
                    onClick={select}
                  >
                    <title>{title}</title>
                    {f.geometry==='summary'?<rect x={fx} y={y+2} width={fw} height={14} fill={automaticMotifPresentationColor(t,TRACK_COLORS[t.kind]||TRACK_COLORS.custom)} stroke={isGeneratedAutomaticMotifTrack(t)?AUTOMATIC_MOTIF_OUTLINE:undefined} opacity={.25+.65*Math.min(1,Math.log2(f.details.aggregation.count+1)/8)}><title>{f.name}; {f.details.aggregation.boundaryCount||0} boundary events; observed interval coverage {f.details.aggregation.coveredBases} bases</title></rect>:t.kind==="genes"?<>
                      <line x1={fx} x2={Math.min(right,fx+fw)} y1={y+9} y2={y+9} stroke={TRACK_COLORS.genes} strokeWidth="2"/>
                      {exons.slice(0,128).map(exon=>{
                        const start=Math.max(min,exon.start),end=Math.min(max,exon.end);
                        const feature={...f,kind:"Exon",name:`${f.name} · exon ${exon.start+1}–${exon.end}`,start:exon.start,end:exon.end,track:t.id,description:"Reference exon interval; representative annotated transcript. DNA edits do not recompute this model."};
                        return <rect key={exon.start} data-exon="true" x={interval(start,end).x} y={y+4} width={Math.max(.8,interval(start,end).width)} height="10" fill={TRACK_COLORS.genes}
                          onPointerOver={event=>{event.stopPropagation();if(projection.isCurrent())onHover(feature);}} onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();if(projection.isCurrent())onSelect(bindSelectedEvidenceRecord({...feature,url:t.url},t),{zoom:framingActivation(event)});}}/>;
                      })}
                      {!["+","-"].includes(f.strand)?null:<text x={Math.min(right-10,fx+fw*.8)} y={y+13} fill={TRACK_COLORS.genes} fontSize="12" pointerEvents="none">{axis.arrow(f.strand)}</text>}
                      {fw>65&&<foreignObject data-gene-label-viewport="true" x={fx+3} y={y+14} width={Math.max(0,geneHitWidth-3)} height={12} pointerEvents="none"><div xmlns="http://www.w3.org/1999/xhtml" style={{color:'#a4dbbe',fontSize:10,lineHeight:'12px',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',pointerEvents:'none'}}>{geneLabel}</div></foreignObject>}
                    </>:value===null?<path d={`M ${fx} ${y+8} l 4 8 m -4 0 l 4 -8`} stroke="#82929e"><title>Missing value — unavailable</title></path>:<rect
                      x={fx}
                      y={signal?y+12-Math.max(0,value)*10:y+2}
                      width={fw}
                      height={signal?Math.max(.75,Math.abs(value)*10):14}
                      rx="2"
                      fill={automaticMotifPresentationColor(t,primerPresentationColor(t,TRACK_COLORS[t.kind] || TRACK_COLORS.custom))}
                      stroke={isGeneratedAutomaticMotifTrack(t)?AUTOMATIC_MOTIF_OUTLINE:undefined}
                      opacity=".85"
                    />}
                    {t.presentation==='primer-pair-selection'&&['+','-'].includes(f.strand)&&<text x={fx+fw/2} y={y+13} textAnchor="middle" fill="#07121a" pointerEvents="none">{axis.arrow(f.strand)}</text>}
                  </g>
                );
              })}
            {overflow>0&&<text x={right} y={top+row*rowHeight+12} textAnchor="end" fill="#f3b776" fontSize="10"
              stroke="#0d171d" strokeWidth="3" paintOrder="stroke"
              role="button" tabIndex="0" aria-label={`Inspect ${overflow} additional ${t.kind} features`}
              onKeyDown={(event)=>{if(["Enter"," "].includes(event.key)){event.preventDefault();event.currentTarget.dispatchEvent(new MouseEvent("click",{bubbles:true}));}}}
              onClick={()=>projection.isCurrent()&&onSelect(bindSelectedEvidenceRecord({kind:"Track overflow",name:`${overflow} additional ${t.label||t.kind} features`,start:min,end:max,
                details:{visibleFeatureCount:visible.length,displayedFeatureCount:300,additionalFeatures:(signal?projectSignal(visible,min,max,140):visible).slice(300)}},t))}>
              Showing 300 / {visible.length} · click for additional features
            </text>}
            {projection.status==='ready'&&!t.features.length && (
              <text
                x={left + 10}
                y={top + row * rowHeight + 12}
                fill="#60727f"
                fontSize="10"
              >
                {evidenceCoverageLabel(t)}
              </text>
            )}
          </GatedTrackRow>
        );})}
        <text
          x="14"
          y={top + rows.length * rowHeight + 12}
          className="svg-label"
        >
          Your annotations
        </text>
        {state.annotations
          .filter(a => !a.hidden && a.status !== 'resolved')
          .flatMap(a => annotationFragments(a,state).map((fragment,index) => ({...a,...fragment,fragmentIndex:index,annotationStart:a.start,annotationEnd:a.end})))
          .filter(
            (a) => a.end + state.start > min && a.start + state.start < max,
          )
          .map((a) => (
            <g
              key={`${a.id}:${a.fragmentIndex}`}
              onClick={event =>
                !secondaryPointerActivation(event)&&onSelect({
                  ...markAnnotationInspection(a,workspaceId),
                  name: a.label,
                  kind: "Annotation",
                  start: a.start + state.start,
                  end: a.end + state.start,
                  ...(a.anchor?.domain === 'reference' ? { referenceStart:a.anchor.start,referenceEnd:a.anchor.end,assembly:a.anchor.assembly,chrom:a.anchor.contig } : {}),
                },{zoom:framingActivation(event)})
              }
            >
              <rect
                x={interval(a.start+state.start,a.end+state.start).x}
                y={top + rows.length * rowHeight + 2}
                width={Math.max(2,interval(a.start+state.start,a.end+state.start).width)}
                height="15"
                fill={a.color}
                rx="3"
              />
              <text
                x={interval(a.start+state.start,a.end+state.start).x+4}
                y={top + rows.length * rowHeight + 13}
                fill="#091414"
                fontSize="10"
              >
                {a.label}
              </text>
            </g>
          ))}
        {peers
          .filter(
            (p) =>
              p.cursor !== null &&
              p.cursor + state.start >= min &&
              p.cursor + state.start <= max,
          )
          .map((p) => (
            <g key={p.connectionId} pointerEvents="none">
              <line
                x1={x(p.cursor + state.start)}
                x2={x(p.cursor + state.start)}
                y1="27"
                y2={height - 12}
                stroke={p.user.color}
                strokeWidth="2"
              />
              <text
                x={x(p.cursor + state.start) + 4}
                y={height - 7}
                fill={p.user.color}
                fontSize="10"
              >
                {p.user.name}
              </text>
            </g>
          ))}
      </svg>
      {rows.filter(track=>track.kind==='genes').map(track=>{
        const items=[...displayedGeneExons(track)].map(([feature,exons])=>({feature,count:exons.length})).filter(item=>item.count>128);
        return items.length?<ExonOmissionDetails key={track.id} track={track} items={items} onSelect={(...args)=>projection.isCurrent()&&onSelect(...args)}/>:null;
      })}
      <span className="track-hint">
        {strand==='-'?'Reverse-complement display; decreasing canonical coordinates left to right. ':'Forward display; increasing canonical coordinates left to right. '}{navigation.hint} · drag base labels to select · UCSC coordinates are 1-based
        in the ruler. Shift-click extends the stable anchor; Alt/Option-drag adds a separate interval.
      </span>
    </div>
  );
}
export default React.memo(SequenceTracks);
