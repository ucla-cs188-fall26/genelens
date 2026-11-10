import {useReferenceMolecularControl} from './use-reference-molecular-control.js';
import {writeSourceSpanLine} from '../shared/source-span-line.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {useAutomaticSceneGate} from './use-automatic-scene-gate.js';
import {canonicalSpanRecords,canonicalSpanCurrent,canonicalSpanGeometry,canonicalSpanGate} from './owned-canonical-transcript-presentation.js';
import {readOwnedWorkingGeneStyles} from './owned-working-gene-style-binding.js';
import NavigationLayerTiming from './NavigationLayerTiming.jsx';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import NavigationBaseTiming from './NavigationBaseTiming.jsx';
import React,{useContext,useMemo,useRef,useState,useLayoutEffect} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {Html,HtmlPortalContext,PresentationBudgetContext,SceneViewInformation} from './ScenePresentationContext.jsx';
import Line from './StableLine.jsx';
import {beginPhaseRender,endPhaseRender} from '../shared/phase-diagnostic.js';
import {createSequenceBaseLookup} from '../shared/sequence-navigation.js';
import {annotationFragments,semanticDetail} from './scene-targets.js';
import {TranscriptParts,GeneSpanMarker} from './SceneTranscriptRenderers.jsx';
import TranscriptContextPresentation from './TranscriptContextPresentation.jsx';
import {EvidenceLanes} from './SceneEvidenceRenderers.jsx';
import {geneColor} from './scene-gene-color.js';
import OverflowChoice from './SceneOverflowChoice.jsx';
import {writeDirtyFloatComponent} from '../shared/dirty-float-attribute.js';
import {useReducedMotion} from './use-reduced-motion.js';
import {settleMotionTransition} from '../shared/reduced-motion-store.js';
import { BASE_COLORS, complement } from "../shared/model.js";
import { guideReferenceMatch } from '../shared/guide-geometry.js';
import { displayedGuideComplexes } from '../shared/guide-presentation.js';
import {mergeTranscriptDisplayRecords,transcriptSpanSegments} from '../shared/transcript-presentation.js';
import {transcriptDisplayIdentity,transcriptSourceIdentity,transcriptDisplayLabel,prioritizeTranscripts} from '../shared/transcript-display.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {AUTOMATIC_PRESENTATION_GATE} from '../shared/automatic-scene-gate.js';
import {useStagedSceneEvidence} from './use-staged-scene-evidence.js';
import {useGeneStructureGates} from './use-gene-structure-gates.js';
import {useStagedGeneStructure} from './use-staged-gene-structure.js';
import {useStagedTranscriptParts} from './use-staged-transcript-parts.js';
import {declaredSourceVersion} from '../shared/local-layer-state.js';
import {combinedPresentationGate} from '../shared/combined-presentation-gate.js';
import {bindSelectedEvidenceRecords} from '../shared/evidence-selected-source.js';
import {transcriptPreparationWindow} from '../shared/transcript-window.js';
import {useStableRows} from './use-stable-rows.js';

const INSTANCE_CAPACITY = 384;
const BASE_GLYPHS="ACGTRYSWKMBDHVN";
// Three's raycaster does not exclude invisible objects automatically.
// Hidden precision targets must never occlude a visible evidence object.
function visibleInstanceRaycast(raycaster,hits){if(this.visible){const first=hits.length;THREE.InstancedMesh.prototype.raycast.call(this,raycaster,hits);if(this.userData.readyBases)for(let i=hits.length-1;i>=first;i--){const ready=this.userData.readyBases[Math.floor(hits[i].instanceId/2)];if(!(typeof ready==='function'?ready():ready))hits.splice(i,1);}}}
function SourceSpanLine({segment,capsule,frame,color}){
 const line=useRef();useFrame(()=>{const item=line.current;if(item)item.visible=writeSourceSpanLine(item.geometry,segment,frame.current);});
 return <Line ref={line} points={segment.points} color={color} lineWidth={2}/>;
}
const SourceSpanLines=React.memo(function SourceSpanLines({entry,capsule,frame,color}){return entry.segments.map((segment,index)=><SourceSpanLine key={index} segment={segment} capsule={capsule} frame={frame} color={color}/>);});
function SourceGeneSpanInformation({capsule,visualGate,title,children}){
 const bind=useAutomaticDOMGate(visualGate??canonicalSpanGate(capsule));
 return <SceneViewInformation title={title}><span ref={bind}>{children}</span></SceneViewInformation>;
}
function SourceTranscriptVisualGroup({visualGate,children,...props}){
 const group=useRef();useAutomaticSceneGate(visualGate,group);
 return <group ref={group} {...props}>{children}</group>;
}
// Last prepared exons per transcript stay drawn until the next window is ready.
function retainPreparedParts(retained,gene,prepared){const key=transcriptSourceIdentity(gene);if(prepared?.status==='ready')retained.set(key,prepared.geometryParts);return retained.get(key)??null;}
// Plain copies of the genes last drawn from a funded preparation. Capsules release
// on every new window; this stays drawn, noninteractive, until the next is ready.
const retiredGeneGate=Object.freeze({isCurrent:()=>false,subscribe:()=>()=>{}}),ignoreRetiredGene=()=>{};
function useKnownGenes({enabled,displayed,status,context,preparation,capsule,retained,colorFor}){
  const known=useRef(null);
  useLayoutEffect(()=>{
    if(!enabled||!displayed.length)return;
    known.current={context,genes:displayed.map((gene,index)=>{
      const prepared=preparation?.sectionFor?.(gene),structural=preparation?.structuralPartsFor?.(gene),entry=capsule?canonicalSpanGeometry(capsule,gene):null;
      return {key:transcriptSourceIdentity(gene),gene:{name:gene.name,start:gene.start,end:gene.end,strand:gene.strand},color:colorFor(gene,index),
        spans:(entry?.segments??transcriptSpanSegments(gene)).map(({start,end})=>({start,end})),
        parts:[...(prepared?.status==='ready'?prepared.geometryParts:structural?.geometryParts??retained.get(transcriptSourceIdentity(gene))??[])].map(({start,end,segmentType})=>({start,end,segmentType}))};
    })};
  },[enabled,displayed,preparation,capsule,context]);
  return enabled&&known.current?.context===context?{genes:known.current.genes,hidden:!!displayed.length||status==='ready'}:null;
}
// True when any mesh or line under root is drawn this frame (every ancestor visible).
function anyDrawnVisible(root){
  if(!root?.visible)return false;const stack=[...root.children];
  while(stack.length){const object=stack.pop();if(!object.visible)continue;if(object.isMesh||object.isLine||object.isLine2||object.isLineSegments2)return true;stack.push(...object.children);}
  return false;
}
// Stays mounted and only toggles: remounting label roots at each handover flashes.
// `covered` is checked every frame: the last known genes stay drawn until the
// current rows are actually visible, so a pending or stale transcript layout
// never leaves the gene blank.
function KnownGeneContext({genes,hidden,covered,yFor,min,max,center,span}){
  const x=coord=>(coord-center)/span*22,shown=useRef(!hidden),lines=useRef(new Map());
  const visibility=useMemo(()=>{const listeners=new Set();return {listeners,gate:Object.freeze({isCurrent:()=>shown.current,subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);}})};},[]);
  const show=next=>{if(next===shown.current)return;shown.current=next;for(const group of lines.current.values())group.visible=next;for(const listener of [...visibility.listeners])listener();};
  useLayoutEffect(()=>{if(!covered)show(!hidden);},[hidden,covered,visibility]);
  useFrame(()=>{if(covered)show(!covered());});
  const lineGroup=key=>group=>{if(group){group.visible=shown.current;lines.current.set(key,group);}else lines.current.delete(key);};
  return genes.map((known,index)=><group key={known.key} position={[0,yFor(index,known.key),0]}>
    <group ref={lineGroup(known.key)}>{known.spans.filter(segment=>segment.end>min&&segment.start<max).map((segment,i)=><Line key={i} points={[[x(Math.max(min,segment.start)),0,0],[x(Math.min(max,segment.end)),0,0]]} color={known.color} lineWidth={2}/>)}</group>
    <TranscriptParts gene={known.gene} visualGate={visibility.gate} projectionGate={retiredGeneGate} preparedParts={known.parts.filter(part=>part.end>min&&part.start<max)} min={min} max={max} center={center} span={span} color={known.color} onSelect={ignoreRetiredGene} onHover={ignoreRetiredGene} showControls={false}/>
  </group>);
}
function GeneStructure({stagedEvidence:providedStagedEvidence,prepareSignalObservation,geneRegionStyles,navigationMeasurement,navigationLayerReaders,state,view,data,chromosomeOverview,onSelect,onHover,onNavigate,selectedFeature,workspaceId,userId,historyIndex=null,isLive=true,projectionScheduler,peers=[],strand="+",transcriptScope,canInspectTranscript,onInspectTranscript,transcriptReportChannel,transcriptModels:canonicalTranscriptModels,transcriptPreparation:providedTranscriptPreparation}){
  const budget=useContext(PresentationBudgetContext),binLimit=budget.evidenceBins;
  const min=view.center-view.span/2,max=view.center+view.span/2;
  const prep=transcriptPreparationWindow(view.center,view.span);
  const evidenceOwner=useMemo(()=>Object.freeze({}),[workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,state.browsingReference,declaredSourceVersion(state),data?.genome,data?.chrom,declaredSourceVersion(data||{}),strand]);
  const stagedGenes=useStagedGeneStructure({owner:evidenceOwner,contextKey:JSON.stringify([workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,strand]),state,data,chromosomeOverview,min:prep.min,max:prep.max,center:(prep.min+prep.max)/2,selected:selectedFeature,scheduler:projectionScheduler,enabled:providedTranscriptPreparation===undefined});
  const spanRoot=useThree(value=>value.get),spanCapsule=providedTranscriptPreparation?.spanCapsule,sourceSpans=spanCapsule?canonicalSpanRecords(spanCapsule,spanRoot):undefined,spanGroup=useRef(),spanFrame=useRef(null);
  useLayoutEffect(()=>{if(sourceSpans){const frame=spanFrame.current??(spanFrame.current={});frame.center=view.center;frame.span=view.span;frame.min=min;frame.max=max;frame.active=canonicalSpanCurrent(spanCapsule);}else spanFrame.current=null;},[sourceSpans,view.center,view.span,min,max]);
  const spanGate=canonicalSpanGate(spanCapsule),invalidateSpans=useMemo(()=>()=>{if(spanFrame.current)spanFrame.current.active=false;},[]);
  useAutomaticSceneGate(spanGate,spanGroup,undefined,undefined,invalidateSpans);
  useFrame(()=>{const active=!spanCapsule||canonicalSpanCurrent(spanCapsule);if(spanGroup.current)spanGroup.current.visible=active;if(spanFrame.current)spanFrame.current.active=active;});
  const genes=providedTranscriptPreparation?.models??stagedGenes.genes,displayedGenes=sourceSpans===undefined?(providedTranscriptPreparation?.displayed??stagedGenes.displayed):(sourceSpans??[]),geneStatus=providedTranscriptPreparation?.status??stagedGenes.status;
  const localEvidenceOwner=useMemo(()=>Object.freeze({}),[workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,data?.genome,data?.chrom,strand]);
  const localStagedEvidence=useStagedSceneEvidence({owner:localEvidenceOwner,dnaKey:`${state.sequenceRevision?.id??''}|${state.start}|${state.sequence}`,enabled:providedStagedEvidence===undefined,prepareSignalObservation,tracks:providedStagedEvidence===undefined?data?.tracks:undefined,overlays:state.overlays,min,max,limit:binLimit,selected:selectedFeature,excludeGenes:true,fullOverflow:true,scheduler:projectionScheduler});
  const stagedEvidence=providedStagedEvidence??localStagedEvidence;
  const tracks=stagedEvidence.tracks;
  const models=providedTranscriptPreparation?.models??canonicalTranscriptModels??genes;
  const modelOwner=useMemo(()=>Object.freeze({}),[evidenceOwner,prep.min,prep.max,transcriptScope,stagedGenes.status,genes]);
  const localParts=useStagedTranscriptParts({scope:modelOwner,sourceOwner:evidenceOwner,sourceModels:models,models,displayed:displayedGenes,min:prep.min,max:prep.max,includeGeneExonCounts:true,scheduler:projectionScheduler,enabled:providedTranscriptPreparation===undefined});
  const transcriptPreparation=providedTranscriptPreparation===undefined?localParts:providedTranscriptPreparation;
  const inspectCurrent=useMemo(()=>()=>((providedTranscriptPreparation?.isCurrent??stagedGenes.isCurrent)())&&(!canInspectTranscript||canInspectTranscript()===true),[providedTranscriptPreparation,stagedGenes.isCurrent,canInspectTranscript]);
  const modelGateFor=useGeneStructureGates({owner:modelOwner,models,canInspect:inspectCurrent,membership:transcriptPreparation?.membership??null});
  const inspectionPermission=useMemo(()=>({isCurrent:()=>!canInspectTranscript||canInspectTranscript()===true,subscribe:()=>()=>{}}),[canInspectTranscript]),retainedParts=useRef(new Map());
  const x=coord=>(coord-view.center)/view.span*22;
  const geneRows=useStableRows(displayedGenes.map(transcriptSourceIdentity));
  const recordStyles=readOwnedWorkingGeneStyles(geneRegionStyles?.binding,displayedGenes);
  const knownGenes=useKnownGenes({enabled:true,displayed:displayedGenes,status:geneStatus,context:JSON.stringify([workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,strand]),preparation:transcriptPreparation,capsule:spanCapsule,retained:retainedParts.current,colorFor:(gene,index)=>recordStyles?.[index]?new THREE.Color(recordStyles[index].color):geneColor(gene.name)});
  return <group>
    <NavigationLayerTiming measurement={navigationMeasurement} readers={navigationLayerReaders} evidence={stagedEvidence} transcripts={transcriptPreparation} transcriptCount={models.length} genes={stagedGenes} state={state}/>
    {geneStatus!=='ready'&&<SceneViewInformation title="Gene annotation">Gene annotation: {geneStatus}{genes.length?' · Known context is noninteractive while the current window is prepared.':'. Annotation absence is not established.'}</SceneViewInformation>}
    {geneStatus==='ready'&&!genes.length&&<SceneViewInformation title="Gene annotation">No gene annotation returned for this window · reference context remains below</SceneViewInformation>}
    <TranscriptContextPresentation models={models} displayed={displayedGenes} min={min} max={max} strand={strand} scope={transcriptScope} canInspect={canInspectTranscript} onSelect={onInspectTranscript??onSelect} channel={transcriptReportChannel} projectionGateFor={modelGateFor} scheduler={projectionScheduler} preparation={transcriptPreparation} geneView/>
    {geneRegionStyles&&displayedGenes.length>0&&(!recordStyles||recordStyles.some(style=>!style))&&<SceneViewInformation title="Gene colors">Gene colors use names while source record colors {geneRegionStyles.status==='pending'?'are preparing':'are unavailable for some records'}.</SceneViewInformation>}
    {knownGenes&&<KnownGeneContext {...knownGenes} covered={()=>geneStatus==='ready'&&!displayedGenes.length&&sourceSpans!==null||anyDrawnVisible(spanGroup.current)} yFor={(index,key)=>2-(geneRows.get(key)??index)*1.6} min={min} max={max} center={view.center} span={view.span}/>}
    <group ref={spanGroup}>{displayedGenes.map((gene,index)=>{
      const y=2-(geneRows.get(transcriptSourceIdentity(gene))??index)*1.6,prepared=transcriptPreparation?.sectionFor?.(gene),structural=prepared?.status==='ready'?null:transcriptPreparation?.structuralPartsFor?.(gene),visibleExons=prepared?.status==='ready'?prepared.visibleExons:null,color=recordStyles?.[index]?new THREE.Color(recordStyles[index].color):geneColor(gene.name);
      const entry=spanCapsule?canonicalSpanGeometry(spanCapsule,gene):null,spans=entry?null:transcriptSpanSegments(gene).filter(segment=>segment.end>min&&segment.start<max);
      if(entry&&!entry.segments.some(segment=>segment.end>min&&segment.start<max))return null;
      return <SourceTranscriptVisualGroup visualGate={entry?.visualGate??structural?.visualGate??spanGate} key={transcriptSourceIdentity(gene)} position={[0,y,0]}>
        {entry?<SourceSpanLines entry={entry} capsule={spanCapsule} frame={spanFrame} color={color}/>:spans.map((segment,i)=><Line key={i} points={[[x(Math.max(min,segment.start)),0,0],[x(Math.min(max,segment.end)),0,0]]} color={color} lineWidth={2}/>)}
        <TranscriptParts gene={gene} visualGate={entry?.visualGate??structural?.visualGate} structuralParts={structural?.geometryParts} projectionGate={modelGateFor(gene)} permissionGate={inspectionPermission} preparedParts={retainPreparedParts(retainedParts.current,gene,prepared)} min={min} max={max} center={view.center} span={view.span} color={color} onSelect={onSelect} onHover={onHover} showControls={false}/>
        <SourceGeneSpanInformation capsule={spanCapsule} visualGate={entry?.visualGate??structural?.visualGate} title={`${gene.name} transcript span`}>Gene span {(gene.start+1).toLocaleString()}–{gene.end.toLocaleString()} bp{visibleExons==null?' · exon detail preparing':visibleExons>=128?" · exon detail capped at 128":""}</SourceGeneSpanInformation>
      </SourceTranscriptVisualGroup>;
    })}</group>
    {stagedEvidence.layers.some(layer=>layer.status!=='ready')&&<SceneViewInformation title="Reference evidence"><div data-gene-evidence-status={stagedEvidence.status}>Reference evidence: {stagedEvidence.status}. Ready sources remain available; pending or unavailable sources do not establish absence.</div></SceneViewInformation>}
    {providedStagedEvidence===undefined&&<EvidenceLanes tracks={tracks} observationOwnerFor={stagedEvidence.observationOwnerFor} requestObservation={stagedEvidence.requestObservation} acknowledgeObservation={stagedEvidence.acknowledgeObservation} visualGateFor={stagedEvidence.visualGateFor} projectionGateFor={stagedEvidence.gateFor} isProjectionCurrent={stagedEvidence.isCurrent} selectedFeature={selectedFeature} baseY={-1.65} rowSpacing={.72} min={min} max={max} center={view.center} span={view.span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/>}
    {state.annotations.flatMap(annotation=>annotationFragments(annotation,state).map((fragment,index)=>({...annotation,...fragment,renderKey:`${annotation.id}:fragment:${index}`}))).filter(annotation=>!annotation.hidden&&annotation.status!=="resolved"&&(!annotation.kind||annotation.kind==="highlight")&&annotation.start+state.start<max&&annotation.end+state.start>min).map(annotation=>{
      const start=Math.max(min,annotation.start+state.start),end=Math.min(max,annotation.end+state.start);
      return <group key={annotation.renderKey||annotation.id} position={[(x(start)+x(end))/2,3.45,0]}>
        <mesh onClick={event=>{if(secondaryPointerActivation(event))return;event?.stopPropagation?.();onSelect({...markAnnotationInspection(annotation,workspaceId),start:annotation.start+state.start,end:annotation.end+state.start,kind:"Annotation"},{zoom:framingActivation(event)});}}><boxGeometry args={[Math.max(.05,x(end)-x(start)),.14,.4]}/><meshStandardMaterial color={annotation.color||"#f3b776"}/></mesh>
        <Html position={[0,.3,.5]} center style={{pointerEvents:"none",fontSize:11,color:annotation.color||"#f3b776",whiteSpace:"nowrap"}}>{annotation.label||annotation.name||"Annotation"}</Html>
      </group>;
    })}
    {peers.filter(peer=>peer.cursor!==null&&peer.cursor+state.start>=min&&peer.cursor+state.start<=max).map(peer=><group key={peer.connectionId} position={[x(peer.cursor+state.start),4.2,0]}><Line points={[[0,-.3,0],[0,0,0]]} color={peer.user.color} lineWidth={2}/><Html center><span className="scene-user" style={{background:peer.user.color}}>{peer.user.name}</span></Html></group>)}
    <SceneViewInformation title="Gene view legend">Reference gene annotations · boxes: representative exons · color: gene identity{genes.length>2?` · 2/${genes.length} transcripts shown; choose alternatives above`:""}<br/>Thick: CDS · thin pale: UTR · outlined: coding unknown / noncoding · connectors: introns · arrows: strand<br/>Reference tracks are not recomputed by DNA edits · not physical folding</SceneViewInformation>
  </group>;
}
function BasePairs({ points, geometryPoints=points, presentationCount=points.length, detailed, skeleton, labels, radialScale, chrom, onSelect, onHover, interactionMode, onRange, selectedRange, selectedIntervals, editableStart, editableLength, displayedStrand="+", theme="dark", navigationMeasurement }) {
  const readyBases=useMemo(()=>points.map(point=>point.base?(point.isCurrent??true):false),[points]);
  const referenceCurrent=useMemo(()=>points.find(point=>point.isCurrent)?.isCurrent,[points]);
  const phaseRender=beginPhaseRender(globalThis.window,'BasePairs');
  const bonds=useRef(),sugars=useRef(),letters=useRef(),pickTargets=useRef();
  const {camera,size}=useThree();
  const projection=useMemo(()=>[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],[]);
  useFrame(()=>{
    const current=!referenceCurrent||referenceCurrent();
    if(bonds.current)bonds.current.visible=current&&!skeleton;
    if(sugars.current)sugars.current.visible=current&&detailed;
    if(pickTargets.current)pickTargets.current.visible=current&&interactionMode==='select'&&detailed;
    if(!current){if(letters.current)letters.current.visible=false;return;}
    if(!letters.current||points.length<2)return;
    const [a,b,c]=projection,scale=Math.min(3,72/Math.max(1,presentationCount));
    a.set(points[0].x,1.8*radialScale,0).applyMatrix4(letters.current.matrixWorld);
    b.set(points[1].x,1.8*radialScale,0).applyMatrix4(letters.current.matrixWorld);
    c.setFromMatrixColumn(camera.matrixWorld,1).multiplyScalar(.29*scale).add(a);
    a.project(camera);b.project(camera);c.project(camera);
    const spacing=Math.hypot((b.x-a.x)*size.width/2,(b.y-a.y)*size.height/2),height=Math.hypot((c.x-a.x)*size.width/2,(c.y-a.y)*size.height/2);
    letters.current.visible=Boolean(labels&&spacing>=12&&height>=12);
  });
  const selectionDrag=useRef(null);
  useLayoutEffect(()=>{onHover(null);},[points,onHover]);
  const atlas=useMemo(()=>{
    const canvas=document.createElement("canvas");canvas.width=BASE_GLYPHS.length*256;canvas.height=256;
    const context=canvas.getContext("2d");context.font="bold 210px monospace";
    context.textAlign="center";context.textBaseline="middle";context.fillStyle="#ffffff";
    for(const [index,base] of [...BASE_GLYPHS].entries())context.fillText(base,index*256+128,135);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    return texture;
  },[]);
  const labelGeometry=useMemo(()=>{
    const geometry=new THREE.PlaneGeometry(.24,.29);
    geometry.setAttribute("glyph",new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY),1));
    geometry.setAttribute("letterColor",new THREE.InstancedBufferAttribute(new Float32Array(INSTANCE_CAPACITY*3),3));
    return geometry;
  },[]);
  const labelMaterial=useMemo(()=>new THREE.ShaderMaterial({
    uniforms:{atlas:{value:atlas}},transparent:true,depthWrite:false,side:THREE.DoubleSide,
    vertexShader:`attribute float glyph; attribute vec3 letterColor; varying vec2 letterUV; varying vec3 tint; varying float exactBase;
      void main(){exactBase=step(0.0,glyph);letterUV=vec2((uv.x+max(0.0,glyph))/15.0,uv.y);tint=letterColor;
      vec4 center=modelViewMatrix*instanceMatrix*vec4(0.0,0.0,0.0,1.0);
      vec2 scale=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
      center.xy+=position.xy*scale;
      gl_Position=projectionMatrix*center;}`,
    fragmentShader:`uniform sampler2D atlas; varying vec2 letterUV; varying vec3 tint; varying float exactBase;
      void main(){if(exactBase<0.5)discard;vec4 ink=texture2D(atlas,letterUV);if(ink.a<0.05)discard;gl_FragColor=vec4(tint,ink.a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }),[atlas]);
  useLayoutEffect(()=>()=>{atlas.dispose();labelGeometry.dispose();labelMaterial.dispose();},[atlas,labelGeometry,labelMaterial]);
  useLayoutEffect(()=>{
    // Base substitutions change glyphs/colors, not positions or pick bounds.
    const points=geometryPoints;
    const transform=new THREE.Object3D(),a=new THREE.Vector3(),b=new THREE.Vector3(),delta=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),color=new THREE.Color();
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const instance=index*2+strand;
      a.set(...(strand?[point.x,0,0]:point.a));b.set(...(strand?point.b:[point.x,0,0]));
      delta.copy(b).sub(a);transform.position.copy(a).add(b).multiplyScalar(.5);
      transform.quaternion.setFromUnitVectors(up,delta.clone().normalize());
      transform.scale.set((detailed?.065:.035)*radialScale,delta.length(),(detailed?.065:.035)*radialScale);transform.updateMatrix();
      bonds.current.setMatrixAt(instance,transform.matrix);
      transform.position.set(...(strand?point.b:point.a));transform.quaternion.identity();transform.scale.setScalar(radialScale);transform.updateMatrix();
      sugars.current.setMatrixAt(instance,transform.matrix);sugars.current.setColorAt(instance,color.set(strand?"#8198d4":"#81e0c2"));
      transform.position.set(point.x,(strand?-1.8:1.8)*radialScale,0);transform.scale.setScalar(Math.min(3,72/Math.max(1,presentationCount)));transform.updateMatrix();letters.current.setMatrixAt(instance,transform.matrix);
      if(displayedStrand==="-"){transform.scale.x*=-1;transform.updateMatrix();letters.current.setMatrixAt(instance,transform.matrix);}
      transform.position.set(point.x,0,2.2);transform.quaternion.identity();
      transform.scale.set(Math.max(.04,Math.abs(points[1]?.x-points[0]?.x)||.3),4,.02);transform.updateMatrix();
      pickTargets.current.setMatrixAt(instance,transform.matrix);
    }
    for(const ref of [bonds,sugars,letters,pickTargets]){
      ref.current.count=points.length*2;ref.current.instanceMatrix.needsUpdate=true;
      ref.current.computeBoundingSphere();
    }
    sugars.current.instanceColor&&(sugars.current.instanceColor.needsUpdate=true);
  },[geometryPoints,detailed,labelGeometry,radialScale,displayedStrand,presentationCount]);
  // Native caret/interval changes only recolor bonds. They must not rebuild
  // matrices, precision-pick geometry, letter glyphs or four bounding spheres.
  useLayoutEffect(()=>{
    const color=new THREE.Color();let dirty=false;
    // Three allocates instance colors on first setColorAt. Subsequent writes
    // compare exact Float32 values and preserve pending upload ranges.
    if(!bonds.current.instanceColor&&points.length)bonds.current.setColorAt(0,color.set(0));
    const attribute=bonds.current.instanceColor;
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const base=point.base?((strand^(displayedStrand==="-"?1:0))?complement(point.base):point.base):null;
      const baseColor=theme==="light"?({A:"#147e68",T:"#946c09",G:"#6544a0",C:"#16658a",N:"#56626d"}[base]||"#56626d"):(BASE_COLORS[base]||BASE_COLORS.N);
      color.set(!base?'#8596a6':baseColor);
      const colorOffset=(index*2+strand)*3;
      dirty=writeDirtyFloatComponent(attribute,colorOffset,color.r)||dirty;
      dirty=writeDirtyFloatComponent(attribute,colorOffset+1,color.g)||dirty;
      dirty=writeDirtyFloatComponent(attribute,colorOffset+2,color.b)||dirty;
    }
    if(dirty)attribute.needsUpdate=true;
  },[points,displayedStrand,theme]);
  useLayoutEffect(()=>{
    const color=new THREE.Color(),glyph=labelGeometry.attributes.glyph,letterColor=labelGeometry.attributes.letterColor;let glyphDirty=false,colorDirty=false;
    for(const [index,point] of points.entries())for(let strand=0;strand<2;strand++){
      const instance=index*2+strand,base=point.base?((strand^(displayedStrand==="-"?1:0))?complement(point.base):point.base):null;
      const baseColor=theme==="light"?({A:"#147e68",T:"#946c09",G:"#6544a0",C:"#16658a",N:"#56626d"}[base]||"#56626d"):(BASE_COLORS[base]||BASE_COLORS.N);
      glyphDirty=writeDirtyFloatComponent(glyph,instance,base?Math.max(0,BASE_GLYPHS.indexOf(base)):-1)||glyphDirty;
      color.set(baseColor);const offset=instance*3;
      colorDirty=writeDirtyFloatComponent(letterColor,offset,color.r)||colorDirty;
      colorDirty=writeDirtyFloatComponent(letterColor,offset+1,color.g)||colorDirty;
      colorDirty=writeDirtyFloatComponent(letterColor,offset+2,color.b)||colorDirty;
    }
    if(glyphDirty)glyph.needsUpdate=true;if(colorDirty)letterColor.needsUpdate=true;
  },[points,labelGeometry,displayedStrand,theme]);
  const feature=(event)=>{
    const point=points[Math.floor(event.instanceId/2)];
    return point?.base&&point.isCurrent?.()!==false?{kind:"Base pair",name:`${point.base} · ${complement(point.base)}`,start:Math.floor(point.coord),end:Math.floor(point.coord)+1,
      ...(point.domain?{domain:point.domain,genome:point.genome,chrom:point.chrom,...(point.domain==='reference'?{anchor:{kind:'interval',domain:'reference',assembly:point.genome,contig:point.chrom,start:Math.floor(point.coord),end:Math.floor(point.coord)+1}}:{})}:{}),
      description:`Watson–Crick pairing · ${chrom}:${Math.floor(point.coord)+1}`}:null;
  };
  const publishRange=(offset,final=false)=>{
    const drag=selectionDrag.current;
    if(!drag||!Number.isFinite(offset))return;
    drag.end=Math.max(0,Math.min(editableLength-1,offset));
    onRange?.({start:Math.min(drag.start,drag.end),end:Math.max(drag.start,drag.end)+1},final);
  };
  const pointerOffset=event=>{
    const first=points[0],last=points.at(-1);
    if(!first||!last||last.x===first.x)return null;
    // Intersect the pointer ray with the molecule's local plane, so capture
    // keeps extending the range even after leaving the initial base mesh.
    const localRay=event.ray.clone().applyMatrix4(event.object.matrixWorld.clone().invert());
    const position=localRay.intersectPlane(new THREE.Plane(new THREE.Vector3(0,0,1),0),new THREE.Vector3());
    return position?Math.floor(first.coord+(position.x-first.x)/(last.x-first.x)*(last.coord-first.coord))-editableStart:null;
  };
  const interaction={onPointerOver:(event)=>{event.stopPropagation();const selected=feature(event);if(selected)onHover(selected);},
    onPointerOut:()=>onHover(null),
    onPointerDown:event=>{
      if(secondaryPointerActivation(event)||interactionMode!=="select"||!detailed||event.button!==0)return;
      event?.stopPropagation?.();
      const point=points[Math.floor(event.instanceId/2)];
      const offset=point?Math.floor(point.coord)-editableStart:-1;
      if(!point?.base||point.isCurrent?.()===false||offset<0||offset>=editableLength)return;
      selectionDrag.current={start:offset,end:offset,x:event.clientX,y:event.clientY,moved:false};publishRange(offset);
      event.target.setPointerCapture?.(event.pointerId);
    },
    onPointerMove:event=>{
      if(!selectionDrag.current){event.stopPropagation();const hovered=feature(event);if(hovered)onHover(hovered);return;}
      event?.stopPropagation?.();
      const drag=selectionDrag.current;
      if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>3)drag.moved=true;
      if(drag.moved)publishRange(pointerOffset(event));
    },
    onPointerUp:event=>{
      if(!selectionDrag.current)return;
      event.stopPropagation();publishRange(selectionDrag.current.moved?pointerOffset(event):selectionDrag.current.start,true);selectionDrag.current=null;
      event.target.releasePointerCapture?.(event.pointerId);
    },
    onPointerCancel:()=>{selectionDrag.current=null;},
    onClick:(event)=>{event.stopPropagation();if(interactionMode==="select")return;const selected=feature(event);if(selected)onSelect(selected);}};
  return endPhaseRender(phaseRender,<group>
    {/* Selection targets cover each base's column, not only its tiny bond.
        This makes an initial drag reliable without requiring a preparatory click. */}
    <instancedMesh ref={pickTargets} args={[undefined,undefined,INSTANCE_CAPACITY]}
      visible={interactionMode==="select"&&detailed} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence",readyBases}} {...interaction}>
      <boxGeometry args={[1,1,1]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/>
    </instancedMesh>
    <instancedMesh ref={bonds} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={!skeleton} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence",readyBases,diagnosticRole:'sequence-half-bond',readSequenceSample:instanceId=>{const point=points[Math.floor(instanceId/2)],gate=point?.isCurrent;let current=false;try{current=!!point?.base&&(gate===undefined||(typeof gate==='function'?gate()===true:gate===true));}catch{}return point?{coordinate:point.coord,isCurrent:current}:null;}}} {...interaction}>
      <cylinderGeometry args={[1,1,1,6]}/><meshStandardMaterial/>
    </instancedMesh>
    <instancedMesh ref={sugars} args={[undefined,undefined,INSTANCE_CAPACITY]} visible={detailed} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence",readyBases}} {...interaction}>
      <sphereGeometry args={[.13,10,8]}/><meshStandardMaterial roughness={.4}/>
    </instancedMesh>
    <instancedMesh ref={letters} args={[labelGeometry,labelMaterial,INSTANCE_CAPACITY]} visible={labels} raycast={visibleInstanceRaycast} userData={{genomicTarget:"sequence",readyBases}} {...interaction}/>
    <NavigationBaseTiming measurement={navigationMeasurement} points={points} detailed={detailed} letters={letters} pickTargets={pickTargets} bonds={bonds}/>
  </group>);
}
function Molecule({ navigationMeasurement,stagedEvidence:providedStagedEvidence,guideComplexes:providedGuideComplexes,prepareSignalObservation,referenceSourceReceipt,navigationLayerReaders, state, view, data, onSelect, onHover, peers, interactionMode, onRange, selectedRange, selectionDeletion=null, strand="+",selectedFeature,onNavigate,workspaceId,userId,historyIndex=null,isLive=true,projectionScheduler,transcriptScope,canInspectTranscript,onInspectTranscript,transcriptReportChannel,transcriptModels:canonicalTranscriptModels,transcriptPreparation:providedTranscriptPreparation }) {
  const captionPortal=useContext(HtmlPortalContext);
  const phaseRender=beginPhaseRender(globalThis.window,'Molecule');
  const budget=useContext(PresentationBudgetContext),binLimit=budget.evidenceBins;
  const group = useRef(),deletionMovingFlank=useRef(),deletionAnimation=useRef(null);
  const invalidate=useThree(state=>state.invalidate);
  const systemReducedMotion=useReducedMotion();
  const reducedMotion=view.reducedMotion||systemReducedMotion;
  const [detail,setDetail]=useState(()=>semanticDetail(view.span));
  useLayoutEffect(()=>{setDetail(previous=>{const next=semanticDetail(view.span,previous);return Object.keys(next).every(key=>next[key]===previous[key])?previous:next;});},[view.span]);
  const shape=detail.skeleton?"coarse":detail.labels?"straight":"helix";
  const [transition,setTransition]=useState(()=>({from:shape,to:shape,t:1}));
  useLayoutEffect(()=>{setTransition(previous=>settleMotionTransition(previous,shape,reducedMotion));},[shape,reducedMotion]);
  const span = view.span,
    min = view.center - span / 2,
    max = view.center + span / 2,
    detailed = detail.detailed&&span<=180,
    skeleton = detail.skeleton,
    radialScale = Math.min(1,72 / span);
  const count = Math.min(
      detailed ? 180 : skeleton&&transition.t===1 ? 2 : Math.min(180,budget.geometrySamples),
      detailed ? Math.ceil(max)-Math.ceil(min) : Math.ceil(span),
    ),
    step = span / (count - 1);
  const geometryPoints = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const coord = detailed ? Math.ceil(min)+i+.5 : min + i * step,
          x = ((coord-view.center)/span)*22,
          angle = (coord / 10.5) * Math.PI * 2;
        const sample=mode=>mode==="coarse"?[.025,0]:mode==="straight"?[1.15,0]:[Math.cos(angle)*1.15*radialScale,Math.sin(angle)*1.15*radialScale];
        const from=sample(transition.from),to=sample(transition.to),t=transition.t*transition.t*(3-2*transition.t);
        const y=THREE.MathUtils.lerp(from[0],to[0],t),z=THREE.MathUtils.lerp(from[1],to[1],t);
        return {
          coord,
          x,
          a: [x,y,z],
          b: [x,-y,-z],
        };
      }),
    [count, step, min, span, view.center, detailed, skeleton,radialScale,transition],
  );
  const referenceMolecular=useReferenceMolecularControl({receiver:referenceSourceReceipt?.receiver,cell:referenceSourceReceipt?.cell,actorId:userId,enabled:!!referenceSourceReceipt});
  const originalLookupBase=useMemo(()=>createSequenceBaseLookup(state,data,{actorId:userId}),[userId,state.genome,state.chrom,state.start,state.sequence,state.browsingReference,data?.genome,data?.chrom,data?.start,data?.end,data?.sequence,data?.sequenceStatus,data?.sequenceError,data?.chromosomeSize,data?.referenceCoverage]);
  const lookupBase=useMemo(()=>coordinate=>{const original=originalLookupBase(coordinate);return !referenceSourceReceipt||original.domain==='project'?original:referenceMolecular?.control?.readBase(coordinate)??{status:'unloaded',reason:'Exact sequence is not loaded for this source and coordinate.'};},[originalLookupBase,referenceSourceReceipt,referenceMolecular?.control]);
  const points=useMemo(()=>geometryPoints.map(point=>{const readiness=lookupBase(point.coord);return {...point,base:readiness.base??null,sequenceStatus:readiness.status,isCurrent:readiness.isCurrent,domain:readiness.domain,genome:readiness.domain==='project'?state.genome:data?.genome,chrom:readiness.domain==='project'?state.chrom:data?.chrom,index:Math.floor(point.coord-state.start)};}),[geometryPoints,lookupBase,state.start,state.genome,state.chrom,data?.genome,data?.chrom]);
  const lines = useMemo(
    () => [geometryPoints.map((p) => p.a), geometryPoints.map((p) => p.b)],
    [geometryPoints],
  );
  const deletionFlanks=useMemo(()=>{
    if(!selectionDeletion)return null;
    const left=[],right=[];
    for(const point of points){
      if(point.index<selectionDeletion.start)left.push(point);
      else if(point.index>=selectionDeletion.end)right.push(point);
    }
    const shift=(selectionDeletion.end-selectionDeletion.start)/span*22;
    return strand==='-'
      ?{stationary:right,moving:left,shift}
      :{stationary:left,moving:right,shift:-shift};
  },[points,selectionDeletion?.id,selectionDeletion?.start,selectionDeletion?.end,span,strand]);
  const guideComplexes=useMemo(()=>providedGuideComplexes??displayedGuideComplexes(state,min,max),[providedGuideComplexes,state.analyses,state.overlays,state.chrom,min,max]);
  const evidenceOwner=useMemo(()=>Object.freeze({}),[workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,state.start,state.sequence,state.sequenceRevision?.id,state.browsingReference,declaredSourceVersion(state),data?.genome,data?.chrom,declaredSourceVersion(data||{}),strand]);
  const localEvidenceOwner=useMemo(()=>Object.freeze({}),[workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,data?.genome,data?.chrom,strand]);
  const localStagedEvidence=useStagedSceneEvidence({owner:localEvidenceOwner,dnaKey:`${state.sequenceRevision?.id??''}|${state.start}|${state.sequence}`,enabled:providedStagedEvidence===undefined,prepareSignalObservation,tracks:providedStagedEvidence===undefined?data?.tracks:undefined,overlays:state.overlays,min,max,limit:binLimit,displayedGuides:guideComplexes.displayed,selected:selectedFeature,excludeGenes:providedTranscriptPreparation!==undefined,maximaById:true,scheduler:projectionScheduler});
  const stagedEvidence=providedStagedEvidence??localStagedEvidence;
  const projectedTracks=stagedEvidence.tracks;
  const preparedGenePresentation=useMemo(()=>({models:providedTranscriptPreparation?.models??[],gates:null}),[providedTranscriptPreparation?.models]);
  const genePresentation=useMemo(()=>{
    if(providedTranscriptPreparation!==undefined)return preparedGenePresentation;
    const genes=[],sourceGates=new Map();
    for(const track of projectedTracks.filter(track=>track.kind==="genes")){
      const sourceRecords=[...track.features,...(track.overflow||[])].filter(feature=>feature.geometry!=='summary').map(feature=>({...feature,start:feature.recordStart??feature.start,end:feature.recordEnd??feature.end,transcriptSource:{track:track.id,source:track.source,sourceVersion:track.sourceVersion},[AUTOMATIC_PRESENTATION_GATE]:feature[AUTOMATIC_PRESENTATION_GATE]??track[AUTOMATIC_PRESENTATION_GATE]}));
      for(const gene of bindSelectedEvidenceRecords(sourceRecords,track)){
        genes.push(gene);const key=transcriptSourceIdentity(gene),gates=sourceGates.get(key)||new Set();gates.add(stagedEvidence.gateFor(track));sourceGates.set(key,gates);
      }
    }
    const gates=new Map();for(const [key,values]of sourceGates){let gate=stagedEvidence.viewportGate;for(const value of values)gate=combinedPresentationGate(value,gate);gates.set(key,gate);}
    return {models:mergeTranscriptDisplayRecords(genes).filter(gene=>transcriptSpanSegments(gene).some(segment=>segment.end>min&&segment.start<max)),gates};
  },[projectedTracks,min,max,stagedEvidence.viewportGate,providedTranscriptPreparation===undefined,preparedGenePresentation]);
  const geneMarkers=genePresentation.models;
  const transcriptMembership=providedTranscriptPreparation?.membership;
  const ownedTranscriptOwner=useMemo(()=>Object.freeze({}),[evidenceOwner,min,max,transcriptScope,providedTranscriptPreparation?.token,providedTranscriptPreparation?.models]);
  const inspectOwnedTranscripts=useMemo(()=>()=>providedTranscriptPreparation?.isCurrent()===true&&(!canInspectTranscript||canInspectTranscript()===true),[providedTranscriptPreparation?.isCurrent,canInspectTranscript]);
  const ownedTranscriptGateFor=useGeneStructureGates({owner:ownedTranscriptOwner,models:preparedGenePresentation.models,canInspect:inspectOwnedTranscripts,membership:transcriptMembership??null});
  const legacyTranscriptProjectionGate=useMemo(()=>model=>genePresentation.gates?.get(transcriptSourceIdentity(model))??stagedEvidence.viewportGate,[genePresentation,stagedEvidence.viewportGate]);
  const transcriptProjectionGate=providedTranscriptPreparation===undefined?legacyTranscriptProjectionGate:ownedTranscriptGateFor;
  const transcriptRoot=useThree(value=>value.get),transcriptSpanCapsule=providedTranscriptPreparation?.spanCapsule;
  const sourceTranscriptModels=transcriptSpanCapsule?canonicalSpanRecords(transcriptSpanCapsule,transcriptRoot):undefined;
  const sourceTranscriptVisualGate=canonicalSpanGate(transcriptSpanCapsule);
  const displayedGenes=useMemo(()=>sourceTranscriptModels===undefined?providedTranscriptPreparation?.displayed??prioritizeTranscripts(geneMarkers,selectedFeature,6):(sourceTranscriptModels??[]).filter(gene=>transcriptSpanSegments(gene).some(segment=>segment.end>min&&segment.start<max)),[providedTranscriptPreparation,geneMarkers,selectedFeature,sourceTranscriptModels,min,max]);
  const transcriptModels=providedTranscriptPreparation?.models??canonicalTranscriptModels??geneMarkers;
  const transcriptPartsOwner=useMemo(()=>Object.freeze({}),[evidenceOwner,min,max,transcriptScope,geneMarkers]);
  const localTranscriptParts=useStagedTranscriptParts({scope:transcriptPartsOwner,sourceOwner:evidenceOwner,sourceModels:transcriptModels,models:transcriptModels,displayed:displayedGenes,min,max,scheduler:projectionScheduler,enabled:providedTranscriptPreparation===undefined&&transcriptModels.length>0});
  const transcriptPreparation=providedTranscriptPreparation===undefined?localTranscriptParts:providedTranscriptPreparation;
  const transcriptRows=useStableRows(displayedGenes.map(transcriptSourceIdentity));
  const retainedParts=useRef(new Map());
  const transcriptRowsRoot=useRef();
  const knownGenes=useKnownGenes({enabled:true,displayed:displayedGenes,status:providedTranscriptPreparation?.status,context:JSON.stringify([workspaceId,userId,historyIndex,isLive,state.genome,state.chrom,strand]),preparation:transcriptPreparation,capsule:transcriptSpanCapsule,retained:retainedParts.current,colorFor:()=>'#66dfb1'});
  useFrame(({clock}, delta) => {
    if(transition.t<1){setTransition(current=>({...current,t:Math.min(1,current.t+delta/.3)}));invalidate();}
    if(selectionDeletion&&deletionMovingFlank.current&&deletionFlanks){
      if(deletionAnimation.current?.id!==selectionDeletion.id)deletionAnimation.current={id:selectionDeletion.id,started:clock.elapsedTime};
      const elapsed=clock.elapsedTime-deletionAnimation.current.started,progress=Math.min(1,elapsed/.7),eased=progress*progress*(3-2*progress);
      deletionMovingFlank.current.position.x=deletionFlanks.shift*eased;
      if(progress<1)invalidate();
    }else deletionAnimation.current=null;
    if (group.current) {
      const target = view.rotation || 0;
      group.current.rotation.x = reducedMotion?target:THREE.MathUtils.damp(
        group.current.rotation.x,
        target,
        8,
        delta,
      );
      if(Math.abs(group.current.rotation.x-target)>.001)invalidate();
    }
  });
  return endPhaseRender(phaseRender,(
    <group ref={group}>
      {!deletionFlanks&&lines.map((line, i) => (
        <Line
          key={i}
          userData={{genomicTarget:"sequence"}}
          points={line}
          color={i ? "#607cb9" : "#64cbb7"}
          lineWidth={skeleton ? 1 : Math.max(.6,Math.min(12,5*radialScale))}
        />
      ))}
      {deletionFlanks&&<>
        {deletionFlanks.stationary.length>1&&[deletionFlanks.stationary.map(point=>point.a),deletionFlanks.stationary.map(point=>point.b)].map((line,i)=><Line key={`delete-stationary-${i}`} userData={{genomicTarget:"sequence"}} points={line} color={i ? "#607cb9" : "#64cbb7"} lineWidth={skeleton ? 1 : Math.max(.6,Math.min(12,5*radialScale))}/>)}
        <group ref={deletionMovingFlank}>
          {deletionFlanks.moving.length>1&&[deletionFlanks.moving.map(point=>point.a),deletionFlanks.moving.map(point=>point.b)].map((line,i)=><Line key={`delete-moving-${i}`} userData={{genomicTarget:"sequence"}} points={line} color={i ? "#607cb9" : "#64cbb7"} lineWidth={skeleton ? 1 : Math.max(.6,Math.min(12,5*radialScale))}/>)}
          <BasePairs points={deletionFlanks.moving} geometryPoints={deletionFlanks.moving} presentationCount={points.length} detailed={detailed} skeleton={skeleton} radialScale={radialScale} displayedStrand={strand} theme={view.theme} labels={detail.labels&&Boolean(data?.sequence)} chrom={state.chrom} onSelect={onSelect} onHover={onHover} interactionMode="orbit" onRange={onRange} selectedRange={selectedRange} editableStart={state.start} editableLength={state.sequence.length}/>
        </group>
        <BasePairs points={deletionFlanks.stationary} geometryPoints={deletionFlanks.stationary} presentationCount={points.length} detailed={detailed} skeleton={skeleton} radialScale={radialScale} displayedStrand={strand} theme={view.theme} labels={detail.labels&&Boolean(data?.sequence)} chrom={state.chrom} onSelect={onSelect} onHover={onHover} interactionMode="orbit" onRange={onRange} selectedRange={selectedRange} editableStart={state.start} editableLength={state.sequence.length}/>
      </>}
      {state.overlays.crispr !== false &&
        guideComplexes.displayed
          .map(({g,geometry}) => {
            const x = (((geometry.guide.start+geometry.guide.end)/2 - view.center) / span) * 22,
              width = Math.min(22, ((geometry.guide.end-geometry.guide.start) / span) * 22);
            const referenceMatch = referenceSourceReceipt?(referenceMolecular?.control?.matchGuide(g,geometry)??{status:'unavailable',description:'Reference coverage unavailable; binding is unverified.'}):guideReferenceMatch(g,geometry,data), binding=referenceMatch.description;
            return (
              <group
                key={g.id}
                position={[x, 0, 0]}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  onHover({
                    kind: g.nuclease ? `${g.nuclease} guide complex` : 'Guide candidate',
                    name: g.id,
                    start: geometry.site.start,
                    end: geometry.site.end,
                    description: `Guide ${g.sequence} · PAM ${g.pam || "unknown"} · strand ${g.strand}. ${binding}`,
                  });
                }}
                onPointerOut={() => onHover(null)}
                onClick={(e) => {if(secondaryPointerActivation(e))return;
                  e.stopPropagation();
                  onSelect({
                    kind: "CRISPR guide",
                    name: g.id,
                    start: geometry.site.start,
                    end: geometry.site.end,
                    description: binding,
                    details: g,
                  },{zoom:framingActivation(e)});
                }}
              >
                <mesh
                  userData={{genomicTarget:"evidence"}}
                  position={[0, 0.5, -0.3]}
                  scale={[Math.max(0.7, width / 2), 1.7, 1.3]}
                >
                  <icosahedronGeometry args={[1, 2]} />
                  <meshStandardMaterial
                    color="#d2a5fa"
                    transparent
                    opacity={0.2}
                    roughness={0.6}
                    depthWrite={false}
                  />
                </mesh>
                <Line
                  points={[
                    [-width / 2, 1.6, 0.3],
                    [width / 2, 1.6, 0.3],
                  ]}
                  color="#f3b776"
                  lineWidth={6}
                />
                <Html position={[0, 3.2, 0]} center style={{fontSize:12,color:"#d2a5fa",whiteSpace:"nowrap",pointerEvents:"none"}}>
                  {g.nuclease || 'Guide'} · {g.id}{referenceMatch.status==='matched' ? "" : " · schematic"}
                </Html>
                {geometry.pam && <mesh
                  position={[
                    (((geometry.pam.start+geometry.pam.end)/2 - view.center) / span) * 22 - x,
                    0,
                    0,
                  ]}
                >
                  <sphereGeometry args={[0.22, 12, 8]} />
                  <meshStandardMaterial
                    color="#f3b776"
                    emissive="#f3b776"
                    emissiveIntensity={0.3}
                  />
                </mesh>}
              </group>
            );
          })}
      <NavigationLayerTiming measurement={navigationMeasurement} readers={navigationLayerReaders} evidence={stagedEvidence} transcripts={transcriptPreparation} transcriptCount={transcriptModels.length} state={state}/>
      {!deletionFlanks&&<BasePairs navigationMeasurement={navigationMeasurement} points={points} geometryPoints={geometryPoints} detailed={detailed} skeleton={skeleton} radialScale={radialScale}
        displayedStrand={strand}
        theme={view.theme}
        selectedIntervals={state.selection?.kind==="interval-set"?state.selection.intervals:undefined}
        labels={detail.labels && (referenceSourceReceipt?referenceMolecular?.control?.isCurrent()===true:Boolean(data?.sequence))} chrom={state.chrom}
        onSelect={onSelect} onHover={onHover} interactionMode={interactionMode} onRange={onRange}
        selectedRange={selectedRange} editableStart={state.start} editableLength={state.sequence.length}/>}
      <SceneWindowCaption span={span} skeleton={skeleton} labels={detail.labels} strand={strand} theme={view.theme} sequenceUnavailable={!skeleton&&points.some(point=>!point.base)} portalTarget={captionPortal?.current}/>
      {knownGenes&&<KnownGeneContext {...knownGenes} covered={()=>providedTranscriptPreparation?.status==='ready'&&!displayedGenes.length&&sourceTranscriptModels!==null||anyDrawnVisible(transcriptRowsRoot.current)} yFor={(index,key)=>2.65+(transcriptRows.get(key)??index)*.42} min={min} max={max} center={view.center} span={span}/>}
      <group ref={transcriptRowsRoot}>{displayedGenes.map((gene,index)=>{const prepared=transcriptPreparation?.sectionFor?.(gene),structural=prepared?.status==='ready'?null:transcriptPreparation?.structuralPartsFor?.(gene),spanEntry=transcriptSpanCapsule?canonicalSpanGeometry(transcriptSpanCapsule,gene):null;return <GeneSpanMarker key={transcriptSourceIdentity(gene)} gene={gene} projectionGate={transcriptProjectionGate(gene)} preparedParts={retainPreparedParts(retainedParts.current,gene,prepared)} visualGate={spanEntry?.visualGate??structural?.visualGate??sourceTranscriptVisualGate} structuralParts={structural?.geometryParts} index={transcriptRows.get(transcriptSourceIdentity(gene))??index} min={min} max={max} center={view.center} span={span} onSelect={onSelect} onHover={onHover} strand={strand} showControls={false}/>;})}</group>
      <TranscriptContextPresentation models={transcriptModels} displayed={displayedGenes} projectionGateFor={transcriptProjectionGate} min={min} max={max} strand={strand} scope={transcriptScope} canInspect={canInspectTranscript} onSelect={onInspectTranscript??onSelect} channel={transcriptReportChannel} scheduler={projectionScheduler} preparation={transcriptPreparation}/>
      {guideComplexes.total>guideComplexes.displayed.length&&<SceneViewInformation title="Guide complexes">Guide complexes {guideComplexes.displayed.length}/{guideComplexes.total}; remaining verified sites available in tracks, all results in the analysis panel.</SceneViewInformation>}
      {stagedEvidence.layers.some(layer=>layer.status!=='ready')&&<SceneViewInformation title="Evidence status"><div data-scene-projection-status={stagedEvidence.status}>{stagedEvidence.layers.filter(layer=>layer.status!=='ready').map((layer,index)=><p key={index}>{layer.status!=='pending'?`Evidence unavailable: ${layer.track.label||layer.track.id} · ${layer.reason}`:`Preparing viewport evidence: ${layer.track.label||layer.track.id}`}</p>)}{!canonicalTranscriptModels&&stagedEvidence.layers.some(layer=>layer.track.kind==='genes'&&layer.status!=='ready')&&<p>Transcript context includes ready sources only; pending or failed sources are not absent annotations.</p>}</div></SceneViewInformation>}
      {providedStagedEvidence===undefined&&<EvidenceLanes tracks={projectedTracks} observationOwnerFor={stagedEvidence.observationOwnerFor} requestObservation={stagedEvidence.requestObservation} acknowledgeObservation={stagedEvidence.acknowledgeObservation} visualGateFor={stagedEvidence.visualGateFor} projectionGateFor={stagedEvidence.gateFor} isProjectionCurrent={stagedEvidence.isCurrent} selectedFeature={selectedFeature} min={min} max={max} center={view.center} span={span} onSelect={onSelect} onHover={onHover} onNavigate={onNavigate}/>}
      {state.annotations
        .flatMap(annotation=>annotationFragments(annotation,state).map((fragment,index)=>({...annotation,...fragment,renderKey:`${annotation.id}:fragment:${index}`})))
        .filter((a) => !a.hidden&&a.status!=="resolved"&&(!a.kind||a.kind==="highlight")&&a.end + state.start > min && a.start + state.start < max)
        .map((a) => (
          <mesh
            key={a.renderKey||a.id}
            position={[
              (((a.start + a.end) / 2 + state.start - view.center) / span) * 22,
              2.8,
              0,
            ]}
            onClick={event => {if(secondaryPointerActivation(event))return;
              event?.stopPropagation?.();
              onSelect({
                ...markAnnotationInspection(a,workspaceId),
                start: a.start + state.start,
                end: a.end + state.start,
                kind: "Annotation",
              },{zoom:framingActivation(event)});
            }}
          >
            <boxGeometry
              args={[Math.max(0.05, ((a.end - a.start) / span) * 22), 0.2, 0.5]}
            />
            <meshStandardMaterial color={a.color} transparent opacity={0.8} />
          </mesh>
        ))}
      {peers
        .filter(
          (p) =>
            p.cursor !== null &&
            p.cursor + state.start >= min &&
            p.cursor + state.start <= max,
        )
        .map((p) => (
          <group
            key={p.connectionId}
            position={[
              ((p.cursor + state.start - view.center) / span) * 22,
              3.45,
              0,
            ]}
          >
            <Line
              points={[
                [0, -1, 0],
                [0, 0, 0],
              ]}
              color={p.user.color}
              lineWidth={2}
            />
            <Html center>
              <span className="scene-user" style={{ background: p.user.color }}>
                {p.user.name}
              </span>
            </Html>
          </group>
        ))}
    </group>
  ));
}

// Keep representation wording tied to the same primitive presentation inputs;
// the viewport information registry places prose outside the moving 3D scene.
const SceneWindowCaption=React.memo(function SceneWindowCaption({span,skeleton,labels,strand,theme,sequenceUnavailable=false}){
  return <SceneViewInformation title="Sequence representation">
    {Math.round(span).toLocaleString()} bp window · {skeleton?"coarse coordinate backbone; individual turns not rendered":sequenceUnavailable?'Exact sequence not loaded at every displayed coordinate; neutral scaffold':labels?`Sequence layout · ${strand} strand · 5′ → 3′ · schematic`:"idealized DNA helix, not predicted conformation"}
  </SceneViewInformation>;
});
export {GeneStructure,BasePairs,Molecule};
