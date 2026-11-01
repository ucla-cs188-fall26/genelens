import React,{useLayoutEffect,useMemo,useRef} from 'react';
import * as THREE from 'three';
import {AUTOMATIC_MOTIF_COLOR,isGeneratedAutomaticMotifTrack} from '../shared/automatic-motif-presentation.js';
import {AUTOMATIC_PRESENTATION_GATE,automaticGateCurrent,guardAutomaticRaycast} from '../shared/automatic-scene-gate.js';
import {broadSceneFeaturePosition,sceneChromosomeLayout} from '../shared/scene-chromosome-layout.js';
import {bindSelectedEvidenceRecord} from '../shared/evidence-selected-source.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import {useAutomaticSceneGate} from './use-automatic-scene-gate.js';
import {useAutomaticDOMGate} from './use-automatic-dom-gate.js';
import {SceneViewInformation} from './ScenePresentationContext.jsx';

function BroadMotifTrack({track,state,chromosomes,level,onSelect,onHover}){
 const gate=track[AUTOMATIC_PRESENTATION_GATE],mesh=useRef(),group=useRef(),information=useAutomaticDOMGate(gate);
 useAutomaticSceneGate(gate,group);
 const features=useMemo(()=>{
  const size=state.genome==='custom'?state.start+state.sequence.length:chromosomes.find(item=>item.name===state.chrom)?.size;
  const displayed=level!=='genome'||sceneChromosomeLayout(state,chromosomes).displayed.some(item=>item.name===state.chrom);
  return !displayed||!Number.isSafeInteger(size)?[]:track.features.filter(feature=>Number.isSafeInteger(feature.start)&&Number.isSafeInteger(feature.end)&&feature.start>=(state.genome==='custom'?state.start:0)&&feature.end>feature.start&&feature.end<=size);
 },[track,state.genome,state.chrom,state.start,state.sequence,chromosomes,level]);
 useLayoutEffect(()=>{
  if(!mesh.current)return;const transform=new THREE.Object3D();
  const referenceAtlas=level==='genome'&&state.genome!=='custom'?sceneChromosomeLayout(state,chromosomes):null;
  const atlasIndex=referenceAtlas?.displayed.findIndex(item=>item.name===state.chrom),atlasChromosome=atlasIndex>=0?referenceAtlas.displayed[atlasIndex]:null;
  features.forEach((feature,index)=>{let position=broadSceneFeaturePosition({...feature,genome:state.genome,chrom:state.chrom},state,chromosomes,level);if(atlasChromosome){const height=3*atlasChromosome.size/referenceAtlas.maximum,fraction=(feature.start/2+feature.end/2)/atlasChromosome.size;position=[((atlasIndex%8)-3.5)*2.8,((referenceAtlas.rows-1)/2-Math.floor(atlasIndex/8))*4.5+(3-height)/2-(fraction-.5)*height,.9];}transform.position.set(position[0],position[1],Math.max(.9,position[2]));transform.updateMatrix();mesh.current.setMatrixAt(index,transform.matrix);});
  mesh.current.count=features.length;mesh.current.instanceMatrix.needsUpdate=true;mesh.current.computeBoundingSphere();
 },[features,state.genome,state.chrom,state.start,state.sequence,chromosomes,level]);
 const raycast=useMemo(()=>guardAutomaticRaycast(gate,THREE.InstancedMesh.prototype.raycast),[gate]);
 const record=feature=>bindSelectedEvidenceRecord({...feature,genome:state.genome,chrom:state.chrom,kind:'Motif prediction',track:track.id,source:track.source,[AUTOMATIC_PRESENTATION_GATE]:gate,description:`Local motif prediction from loaded input only; ${state.genome} ${state.chrom} [${feature.start}, ${feature.end}). Not a chromosome-wide or genome-wide scan.`},track);
 if(!automaticGateCurrent(gate))return null;
 return <>
  <group ref={group}>{features.length>0&&<instancedMesh ref={mesh} args={[undefined,undefined,features.length]} raycast={raycast}
    userData={{diagnosticRole:'generated-motif-marker',trackId:track.id,start:features[0]?.start,end:features[0]?.end,featureCount:features.length}}
    onPointerOver={event=>{if(!automaticGateCurrent(gate))return;const feature=features[event.instanceId];if(feature){event.stopPropagation();onHover?.(record(feature));}}}
    onPointerOut={()=>onHover?.(null)}
    onClick={event=>{if(secondaryPointerActivation(event)||!automaticGateCurrent(gate))return;const feature=features[event.instanceId];if(feature){event.stopPropagation();const candidates=[...new Set((event.intersections??[]).filter(hit=>hit.object===event.object&&Number.isInteger(hit.instanceId)).map(hit=>hit.instanceId))].map(index=>features[index]).filter(Boolean).map(record);onSelect?.(record(feature),{world:event.point.toArray(),candidates,zoom:framingActivation(event)});}}}>
   <octahedronGeometry args={[.14,0]}/><meshBasicMaterial color={AUTOMATIC_MOTIF_COLOR}/>
  </instancedMesh>}</group>
  {features.length>0&&<SceneViewInformation title="Automatic motif predictions"><span ref={information}>{features.length} local motif prediction{features.length===1?'':'s'} from the loaded input only · {state.genome} {state.chrom} · {track.source}{track.status==='partial'?' · Partial scan':''}. Gold symbols are enlarged for visibility; Inspector retains exact intervals. Not a genome-wide or chromosome-wide scan.</span></SceneViewInformation>}
 </>;
}
export default function BroadAutomaticMotifs({automaticTracks=[],state,chromosomes=[],level,onSelect,onHover}){
 return <>{automaticTracks.filter(track=>isGeneratedAutomaticMotifTrack(track)&&track[AUTOMATIC_PRESENTATION_GATE]&&Array.isArray(track.features)).map(track=><BroadMotifTrack key={track.id} track={track} state={state} chromosomes={chromosomes} level={level} onSelect={onSelect} onHover={onHover}/>)}</>;
}
