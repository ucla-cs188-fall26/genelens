import BroadAutomaticMotifs from './BroadAutomaticMotifs.jsx';
import {useWorkingMacroRod,useWorkingMacroInstances} from './WorkingMacroLayerTiming.js';
import {secondaryPointerActivation,framingActivation,framingGestureLabel} from '../shared/platform-shortcuts.js';
import {navigationWheelHint} from '../shared/navigation-wheel.js';
import React,{useRef,useState,useLayoutEffect,useMemo} from 'react';
import {useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {Html,SceneViewInformation} from './ScenePresentationContext.jsx';
import Line from './StableLine.jsx';
import AtlasGeneBands from './AtlasGeneBands.jsx';
import {useAtlasGenes} from './use-atlas-genes.js';
import {geneRegionColor,preparedGeneRegionStyle} from './scene-gene-color.js';
import {broadHighlightContext,broadHighlightMarks} from '../shared/broad-highlight.js';
import {markAnnotationInspection} from '../shared/annotation-inspection.js';
import {ATLAS_PINCH_DEPTH} from '../shared/genomic-pinch.js';
import {sceneChromosomeLayout} from '../shared/scene-chromosome-layout.js';
import {customGeneOverview} from '../shared/custom-gene-overview.js';
import {atlasGeneDensity} from '../shared/atlas-gene-density.js';
import {matchingChromosomeMetadata} from '../shared/chromosome-metadata.js';
import {atlasCaption} from '../shared/atlas-caption.js';

function ReferenceHighlightMarks({state,chrom,size,length,vertical=false,position=[0,0,.85],onSelect,onFocusRecord,workspaceId}) {
  const records=broadHighlightMarks(state,chrom,size);
  return <group position={position}>{records.map(({annotation,start:from,end:to,absoluteStart,absoluteEnd},index)=>{
    const start=Math.max(0,Math.min(size,from)),end=Math.max(start,Math.min(size,to));
    if(end<=start)return null;
    const center=((start+end)/2/size-.5)*length,width=Math.max(.025,(end-start)/size*length);
    return <mesh key={`${annotation.id}:${index}`} position={vertical?[0,-center,0]:[center,0,0]} onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();const record={...markAnnotationInspection(annotation,workspaceId),name:annotation.label||'Highlight',genome:state.genome,chrom,start:absoluteStart,end:absoluteEnd,kind:"Annotation"};if(framingActivation(event))onFocusRecord?.(record,{resolveSaved:true});else onSelect?.(record,{world:event.point.toArray()});}}><boxGeometry args={vertical?[.65,width,.02]:[width,.8,.02]}/><meshBasicMaterial color={annotation.color||"#f3b776"} transparent opacity={.7}/></mesh>;
  })}</group>;
}
function ReferenceHighlightSurface({state,workspaceId,genome,chrom,size,length,vertical=false,position=[0,0,.9],metadataAssembly=genome,onReferenceHighlight}) {
  // Passive biological pick surface. SceneInteraction alone owns capture,
  // secondary buttons, wheel, pending preview and durable finalization.
  const context=genome==='custom'||metadataAssembly===genome?broadHighlightContext(state,chrom,size,workspaceId):null;
  return <group position={position}>
    <mesh userData={{highlightSurface:context?{context,size,length,vertical}:null}}>
      <planeGeometry args={vertical?[1,length]:[length,1.1]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} side={THREE.DoubleSide}/>
    </mesh>
  </group>;
}
export function Chromosomes({ automaticTracks,chromosomes, state, onChromosome, onHover,onSelect,onFocusRecord,interactionMode,readOnly,onReferenceHighlight,workspaceId,highlightChromosomeAssembly=state.genome,workingGeneOverview,wheelNavigation,canWheelOpenChromosome,navigationPreferences,atlasGenePublication,atlasGenes:retainedAtlasGenes,pointerChromosome }) {
  const wheelHint=navigationWheelHint(navigationPreferences);
  useLayoutEffect(()=>()=>{if(pointerChromosome)pointerChromosome.current=null;},[pointerChromosome]);
  const zoomInto = (event, chromosome) => {
    const native = event.nativeEvent || event;
    if(native.biolensChromosomeZoom)return;const intent=wheelNavigation?.classify(native,{atlas:true});if(intent?.kind!=='zoom'||!(intent.factor<1))return;
    // A visible rod may still be the previous Canvas commit. Refused source
    // metadata/history must leave this wheel intent to ordinary navigation.
    if(typeof canWheelOpenChromosome==='function'){
      try{if(canWheelOpenChromosome(chromosome)!==true)return;}catch{return;}
    }
    native.biolensChromosomeZoom = true;
    onHover(null);
    onChromosome(chromosome);
  };
  const currentChromosomes=matchingChromosomeMetadata(state,chromosomes,highlightChromosomeAssembly);
  const {candidates,primary,displayed:cs,maximum,rows}=sceneChromosomeLayout(state,currentChromosomes),columns=8;
  // The workspace may own a retained atlas that outlives this view; only a
  // standalone atlas reads its own genes.
  const ownAtlasGenes=useAtlasGenes(state.genome,cs,{...atlasGenePublication,enabled:retainedAtlasGenes===undefined}),providerAtlasGenes=retainedAtlasGenes??ownAtlasGenes,workingOverview=useMemo(()=>workingGeneOverview===undefined?customGeneOverview(state):workingGeneOverview,[workingGeneOverview,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision,state.tracks,state.overlays,state.browsingReference]);
  const macroRod=useWorkingMacroRod(workingOverview);
  const atlasGenes=workingOverview?{[state.chrom]:{overview:workingOverview,status:'ready'}}:providerAtlasGenes;
  const caption=atlasCaption(state,{candidates,primary,displayed:cs});
  return (
    <group>
      <BroadAutomaticMotifs automaticTracks={automaticTracks} state={state} chromosomes={currentChromosomes} level="genome" onSelect={onSelect} onHover={onHover}/>
      {state.genome!=='custom'&&!cs.length&&<SceneViewInformation title="Chromosome metadata"><span>Chromosome metadata unavailable for {state.genome}. Reference chromosome controls are unavailable.</span></SceneViewInformation>}
      {cs.map((c, i) => {
        const x = ((i % columns) - 3.5) * 2.8,
          y = ((rows-1)/2-Math.floor(i / columns)) * 4.5,
          height = (3 * c.size) / maximum,
          radius = Math.min(.24,height/2),
          selected = c.name === state.chrom;
        const origin=state.genome==='custom'?state.start:0;
        const geneStatus=atlasGenes[c.name]?.status==='ready'?`${atlasGenes[c.name].overview.truncated?'Partial · ':''}${atlasGenes[c.name].overview.genes.length} gene regions`:atlasGenes[c.name]?.status==='unavailable'?'Genes unavailable':state.genome==='custom'?'No reference genes':'Loading genes';
        const labelDescription=`${c.size.toLocaleString()} base pairs · ${geneStatus}`;
        const choose=event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();onHover(null);if(framingActivation(event))onChromosome(c);else onSelect?.({kind:"Chromosome",name:c.name,genome:state.genome,chrom:c.name,start:origin,end:origin+c.size,description:state.genome==='custom'?`Working construct · local project extent, not a reference chromosome · ${labelDescription}`:`${state.genome} · ${labelDescription} · Length-scaled schematic, not measured folding.`},{world:event.point?.toArray()||[x,y-2.05,0]});};
        return (
          <group
            key={c.name}
            position={[x, y, 0]}
            onWheel={event => zoomInto(event, c)}
            onPointerEnter={() => {if(pointerChromosome)pointerChromosome.current={name:c.name,open:()=>{if(typeof canWheelOpenChromosome==='function'&&canWheelOpenChromosome(c)!==true)return false;onHover(null);onChromosome(c);return true;}};}}
            onPointerOver={(event) => {event.stopPropagation();
              onHover({
                kind: "Chromosome",
                name: c.name,
                genome: state.genome,
                chrom: c.name,
                description: state.genome==='custom'?`${c.size.toLocaleString()} base pairs · Working construct [${origin}, ${origin+c.size}) · local project extent, not a reference chromosome or measured folding.`:`${c.size.toLocaleString()} base pairs · ${state.genome}. One reference chromosome; length-scaled schematic, not a homologous pair or measured folding.`,
                start: origin,
                end: origin+c.size,
              });}}
            onPointerOut={() => {if(pointerChromosome?.current?.name===c.name)pointerChromosome.current=null;onHover(null);}}
            onClick={choose}
          >
            <mesh ref={macroRod} position={[0,(3-height)/2,0]} userData={{pinchChromosome:{name:c.name,size:c.size,height,axisCenter:(3-height)/2,anchorDepth:ATLAS_PINCH_DEPTH}}}>
              <capsuleGeometry args={[radius,Math.max(0,height-2*radius),6,12]} />
              <meshStandardMaterial
                color={selected ? "#76e0c0" : "#8497a8"}
                roughness={0.38}
                metalness={0.15}
                emissive={selected ? "#1b5346" : "#000000"}
              />
            </mesh>
            {/* Keep tiny contigs selectable without exaggerating their rendered length. */}
            {atlasGenes[c.name]?.overview?.genes?.length>0&&<group position={[0,(3-height)/2,0]}><AtlasGeneBands overview={atlasGenes[c.name].overview} chromosome={c} height={height} radius={radius} onHover={onHover} onSelect={onSelect} onChromosome={onChromosome}/></group>}
            <mesh position={[0,0,-.8]} userData={{pinchChromosome:{name:c.name,size:c.size,height,axisCenter:(3-height)/2,anchorDepth:ATLAS_PINCH_DEPTH}}}>
              <boxGeometry args={[1.2,4.3,.1]}/>
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/>
            </mesh>
            <ReferenceHighlightMarks workspaceId={workspaceId} state={state} chrom={c.name} size={c.size} length={height} vertical position={[0,(3-height)/2,.85]} onSelect={onSelect} onFocusRecord={onFocusRecord}/>
            {interactionMode==="highlight"&&c.size>0&&<ReferenceHighlightSurface state={state} workspaceId={workspaceId} genome={state.genome} metadataAssembly={highlightChromosomeAssembly} chrom={c.name} size={c.size} length={height} vertical position={[0,(3-height)/2,1]} onReferenceHighlight={onReferenceHighlight}/>}
            <Html position={[0, -2.05, 0]} center style={{ color: selected ? "#a1f5d1" : "#b7c3d2", fontSize: 12, textAlign:"center" }}>
              <button className="atlas-chromosome-label" aria-label={`Select ${c.name}`} aria-description={labelDescription} title={`${labelDescription}. Click to inspect; ${framingGestureLabel()} to open chromosome. ${wheelHint}. Zoom in at this chromosome to open it`} onClick={choose} onWheelCapture={event => zoomInto(event, c)} style={{pointerEvents:"auto",background:"transparent",border:0,color:"inherit",font:"inherit",cursor:"pointer"}}><strong>{c.name.replace("chr", "")}</strong><span className="atlas-chromosome-size" style={{opacity:.85}}>{c.size>=1000000?`${(c.size/1e6).toFixed(1)} Mb`:`${(c.size/1000).toFixed(1)} kb`}</span><span className="atlas-chromosome-status" style={{fontSize:10,opacity:.8}}>{geneStatus}</span></button>
              {atlasGenes[c.name]?.status==='unavailable'&&<button type="button" style={{pointerEvents:'auto'}} onPointerDown={event=>event.stopPropagation()} onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();atlasGenes[c.name].retry?.();}}>Retry genes for {c.name}</button>}
            </Html>
          </group>
        );
      })}
      <Html fullscreen calculatePosition={(_,__,size)=>[size.width/2,size.height/2]} style={{pointerEvents:"none"}}>
        <div className="scene-atlas-explanation" style={{position:"absolute",bottom:58,left:0,width:"100%",padding:"0 10px",boxSizing:"border-box",textAlign:"center",color:"#a5b0bb",fontSize:12}}>
        {caption[0]}
        <br/>{caption[1]}
        <br/><span style={{display:"block",textAlign:"center",marginTop:5,fontSize:12,opacity:.85}}>
          {caption[2]}
        </span>
        </div>
      </Html>
    </group>
  );
}
export function ChromosomeGeneBands({ overview,onNavigate,onHover,onSelect }){
  const mesh=useRef(),border=useRef();
  useWorkingMacroInstances(overview,'genes',mesh,border);
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D();
    overview.genes.forEach((gene,index)=>{
      transform.position.set(((gene.start+gene.end)/2-(overview.coordinateOrigin||0))/overview.size*22-11,0,.46+index*.000002);
      transform.scale.set((gene.end-gene.start)/overview.size*22,.7,.09);transform.updateMatrix();
      mesh.current.setMatrixAt(index,transform.matrix);
      mesh.current.setColorAt(index,geneRegionColor(overview,gene,index));
      if(border.current){const style=preparedGeneRegionStyle(overview,gene,index);transform.position.z-=.015;transform.scale.y=style ? .8 : 0;transform.updateMatrix();border.current.setMatrixAt(index,transform.matrix);border.current.setColorAt(index,new THREE.Color(style?.border||'#101820'));}
    });
    mesh.current.count=overview.genes.length;mesh.current.instanceMatrix.needsUpdate=true;
    if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;
    mesh.current.computeBoundingSphere();
    if(border.current){border.current.count=overview.genes.length;border.current.instanceMatrix.needsUpdate=true;if(border.current.instanceColor)border.current.instanceColor.needsUpdate=true;border.current.computeBoundingSphere();}
  },[overview]);
  return <><instancedMesh ref={mesh} args={[undefined,undefined,4000]}
    onPointerOver={event=>{event.stopPropagation();const gene=overview.genes[event.instanceId];if(gene)onHover({...gene,kind:"Gene region",name:gene.name,start:gene.start,end:gene.end,
      description:`Annotated gene span · ${overview.track?.label||overview.track?.id||"UCSC annotation"}. Color encodes gene identity, not expression/activity. ${overview.identityColorPolicy?.meaning||''} Overlapping gene spans may occlude each other. ${overview.truncated?"Partial upstream annotation; missing observations are unknown.":""}`});}}
    onPointerOut={()=>onHover(null)}
    onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();onHover(null);const gene=overview.genes[event.instanceId];if(gene){onSelect?.({...gene,kind:"genes"},{world:event.point.toArray()});if(framingActivation(event))onNavigate?.(Math.round((gene.start+gene.end)/2),Math.max(1000,Math.round((gene.end-gene.start)*1.2)));}}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial roughness={.45}/>
  </instancedMesh>{overview.regionColors?.length>0&&<instancedMesh ref={border} args={[undefined,undefined,4000]} raycast={()=>null} userData={{diagnosticRole:'gene-identity-border'}}><boxGeometry args={[1,1,1]}/><meshBasicMaterial/></instancedMesh>}</>;
}
export function WorkingGeneDensityBands({overview,onHover,onSelect,onNavigate}){
  const mesh=useRef(),summaries=useMemo(()=>atlasGeneDensity(overview),[overview]);
  useWorkingMacroInstances(overview,'density',mesh,null,null,summaries.length);
  useLayoutEffect(()=>{
    if(!mesh.current)return;
    const transform=new THREE.Object3D(),color=new THREE.Color();
    summaries.forEach((summary,index)=>{
      transform.position.set(((summary.start+summary.end)/2-overview.coordinateOrigin)/overview.size*22-11,-.62,.54);
      transform.scale.set((summary.end-summary.start)/overview.size*22,.16,.04);transform.updateMatrix();mesh.current.setMatrixAt(index,transform.matrix);mesh.current.setColorAt(index,color.setHSL(.43,.65,.36+.25*summary.coverage));
    });
    mesh.current.instanceMatrix.needsUpdate=true;if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;mesh.current.computeBoundingSphere();
  },[summaries,overview]);
  if(!summaries.length)return null;
  return <instancedMesh ref={mesh} args={[undefined,undefined,summaries.length]} userData={{diagnosticRole:'working-gene-density-summary'}}
    onPointerOver={event=>{event.stopPropagation();const summary=summaries[event.instanceId];if(summary)onHover?.(summary);}}
    onPointerOut={()=>onHover?.(null)}
    onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();const summary=summaries[event.instanceId];if(!summary)return;onHover?.(null);if(framingActivation(event))onNavigate?.((summary.start+summary.end)/2,Math.max(12,(summary.end-summary.start)*2));else onSelect?.(summary,{world:event.point.toArray()});}}>
    <boxGeometry args={[1,1,1]}/><meshBasicMaterial/>
  </instancedMesh>;
}

export function ChromosomeOverview({ automaticTracks,chromosomes, state, view, onNavigate, onHover,onSelect,onFocusRecord, chromosomeOverview,chromosomeOverviewStatus,chromosomeOverviewError,onRetryChromosomeOverview,interactionMode,readOnly,onReferenceHighlight,workspaceId,highlightChromosomeAssembly=state.genome,workingGeneOverview }) {
  const workingOverview=useMemo(()=>workingGeneOverview===undefined?customGeneOverview(state):workingGeneOverview,[workingGeneOverview,state.genome,state.chrom,state.start,state.sequence,state.reference,state.sequenceRevision,state.tracks,state.overlays,state.browsingReference]);
  const macroRod=useWorkingMacroRod(workingOverview);
  const project=state.genome==='custom';
  if(project&&!state.sequence.length)return <group><SceneViewInformation title="Working construct">Empty working construct · add DNA before highlighting bases</SceneViewInformation></group>;
  const currentChromosomes=matchingChromosomeMetadata(state,chromosomes,highlightChromosomeAssembly);
  const size = project?state.sequence.length:currentChromosomes.find(c => c.name === state.chrom)?.size;
  if(!size)return <group><SceneViewInformation title="Chromosome metadata"><span>Chromosome metadata unavailable for {state.genome} {state.chrom}. Reference chromosome controls are unavailable.</span></SceneViewInformation></group>;
  const highlightSize=size;
  const origin=project?state.start:0;
  const locus = project?size/2:state.sequence.length ? state.start + state.sequence.length / 2 : view.center;
  const marker = THREE.MathUtils.clamp(locus / size, 0, 1) * 22 - 11;
  const overview=workingOverview||(chromosomeOverview?.genome===state.genome&&chromosomeOverview?.chrom===state.chrom?chromosomeOverview:null);
  return <group>
    <BroadAutomaticMotifs automaticTracks={automaticTracks} state={state} chromosomes={currentChromosomes} level="chromosome" onSelect={onSelect} onHover={onHover}/>
    <mesh ref={macroRod} rotation={[0,0,-Math.PI/2]} onClick={event=>{if(secondaryPointerActivation(event))return;
      event.stopPropagation();
      onHover(null);
      const local=event.object.worldToLocal(event.point.clone());
      const center=(project?state.start:0)+THREE.MathUtils.clamp((local.y+11)/22,0,1)*size;
      if(framingActivation(event))onNavigate?.(Math.round(center),Math.min(size,100000));
      else {const base=Math.max(origin,Math.min(origin+size-1,Math.floor(center)));onSelect?.({kind:"Chromosome region",name:state.chrom,start:base,end:base+1},{world:event.point.toArray()});}
    }} onPointerOver={() => onHover({ kind: "Chromosome", name: state.chrom, start: project?state.start:0, end: (project?state.start:0)+size,
      description: project?`${size.toLocaleString()} base pairs · Working construct [${state.start}, ${state.start+size}) · local project extent, not a reference chromosome or measured folding.`:`${size.toLocaleString()} base pairs. Schematic coordinate overview, not measured chromosome conformation. ${framingGestureLabel()} to explore a region.` })}
      onPointerOut={() => onHover(null)}>
      <capsuleGeometry args={[.44,21.12,8,20]} />
      <meshStandardMaterial color="#8bbeb3" roughness={.35} metalness={.18} />
    </mesh>
    <ReferenceHighlightMarks workspaceId={workspaceId} state={state} chrom={state.chrom} size={size} length={22} onSelect={onSelect} onFocusRecord={onFocusRecord}/>
    {interactionMode==="highlight"&&highlightSize>0&&<ReferenceHighlightSurface state={state} workspaceId={workspaceId} genome={state.genome} metadataAssembly={highlightChromosomeAssembly} chrom={state.chrom} size={highlightSize} length={22} onReferenceHighlight={onReferenceHighlight}/>}
    {overview?.genes?.length>0&&<ChromosomeGeneBands overview={overview} onNavigate={onNavigate} onHover={onHover} onSelect={onSelect}/>}
    {project&&overview?.bins?.length>0&&<WorkingGeneDensityBands overview={overview} onHover={onHover} onSelect={onSelect} onNavigate={onNavigate}/>}
    {(overview?.representativeLabels||overview?.genes||[]).filter((_,index)=>index%Math.max(1,Math.ceil((overview.representativeLabels||overview.genes).length/6))===0).slice(0,6).map(gene=>{
      const x=((gene.start+gene.end)/2-(overview.coordinateOrigin||0))/size*22-11;
      return <group key={project?gene.id:gene.name+gene.start} position={[x,0,0]}>
        <Line points={[[0,.5,.5],[0,1.15,.5]]} color="#8addbc" lineWidth={1}/>
        <Html position={[0,1.35,.5]} center><button onClick={event=>{if(secondaryPointerActivation(event))return;onSelect?.({...gene,kind:"genes"},{world:[x,1.35,.5]});if(framingActivation(event))onNavigate?.(Math.round((gene.start+gene.end)/2),Math.min(100000,Math.max(1000,gene.end-gene.start+2000)));}} style={{fontSize:12,color:"#b8ead4",background:"#253d33",border:"1px solid #507764",padding:"2px 5px",borderRadius:3,cursor:"pointer"}}>{gene.name}</button></Html>
      </group>;
    })}
    {project?<Line points={[[-11,-.85,.2],[-11,-1.02,.2],[11,-1.02,.2],[11,-.85,.2]]} color="#f3b776" lineWidth={2}/>:<mesh position={[marker, 0, .5]}>
      <boxGeometry args={[Math.max(.12, Math.min(22, state.sequence.length / size * 22)), 1.4, .16]} />
      <meshStandardMaterial color="#f3b776" emissive="#f3b776" emissiveIntensity={.35} />
    </mesh>}
    <Html position={[0, 2, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#d7ece4" }}>
      <strong>{state.chrom}</strong> · {(size / 1e6).toFixed(2)} Mb
    </Html>
    <Html position={[-11, -1.6, 0]} center style={{ pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>{origin.toLocaleString()}</Html>
    <Html position={[11, -1.6, 0]} center style={{ whiteSpace: "nowrap", pointerEvents: "none", color: "#a9bbc8", fontSize: 12 }}>{(origin+size).toLocaleString()} bp{project?' · working coordinates':''}</Html>
    {Array.from({length:9},(_,index)=>{
      const fraction=(index+1)/10,x=fraction*22-11;
      return <group key={index} position={[x,0,0]}>
        <Line points={[[0,-.7,.1],[0,-1,.1]]} color="#667782" lineWidth={1}/>
        <Html position={[0,-1.6,0]} center style={{pointerEvents:"none",color:"#87959f",fontSize:10,whiteSpace:"nowrap"}}>{project?Math.round(origin+size*fraction).toLocaleString():(size*fraction/1e6).toFixed(1)}{project?' bp':' Mb'}</Html>
      </group>;
    })}
    <SceneViewInformation title="Chromosome annotation">
      {!project&&chromosomeOverviewStatus==='failed'&&<span role="status">Gene annotation read failed; evidence unavailable. {chromosomeOverviewError}<button type="button" style={{pointerEvents:'auto'}} onPointerDown={event=>event.stopPropagation()} onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();onRetryChromosomeOverview?.();}}>Retry chromosome genes</button></span>}
      {framingGestureLabel()} chromosome to explore · {project?'orange bracket: opened working DNA':'orange marker: opened DNA locus'} · schematic, not physical folding
      <br/><span style={{display:"block",textAlign:"center",marginTop:8,color:"#8acfb6"}}>
        {overview?.genes?.length?`${overview.truncated?"PARTIAL · ":""}Colored regions: annotated gene spans · color = gene identity, not expression · neutral = no displayed annotation`:project?"No displayed working gene annotation; neutral does not imply absent genes":overview?`${overview.truncated?'PARTIAL · ':''}0 returned gene regions; neutral rod does not imply absent genes`:chromosomeOverviewStatus==='failed'?"Gene annotation unavailable; neutral rod does not imply absent genes":chromosomeOverviewStatus==='pending'?"Loading chromosome gene annotation; neutral rod does not imply absent genes":"Gene annotation overview unavailable; neutral rod does not imply absent genes"}
        {overview?.warnings?.map((warning,index)=><span key={index} style={{display:'block'}}>{warning}</span>)}
      </span>
      {project&&overview?.bins?.length>0&&<span style={{display:'block'}}>Lower strip: full observed gene/transcript source-record coverage bins, not individual gene intervals{overview.counts?.omittedFragments?` · ${overview.counts.omittedFragments} exact fragments omitted by display budget`:''}</span>}
    </SceneViewInformation>
  </group>;
}
