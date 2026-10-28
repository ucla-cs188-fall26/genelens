import {useWorkingMacroInstances} from './WorkingMacroLayerTiming.js';
import {secondaryPointerActivation,framingActivation} from '../shared/platform-shortcuts.js';
import React,{useLayoutEffect,useRef,useMemo,useCallback} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {ATLAS_PINCH_DEPTH} from '../shared/genomic-pinch.js';
import {atlasGeneDensity} from '../shared/atlas-gene-density.js';
import {geneRegionColor,preparedGeneRegionStyle} from './scene-gene-color.js';

function AtlasGeneBands({overview,height,radius,onHover,onSelect,onChromosome,chromosome}){
  const mesh=useRef(),border=useRef();
  const density=useRef(),densitySignature=useRef(null),{camera,size}=useThree();
  const summaries=useMemo(()=>atlasGeneDensity(overview),[overview]);
  useWorkingMacroInstances(overview,'atlas',mesh,border,density,summaries.length);
  const updateDensity=useCallback(()=>{
    if(!density.current)return;
    const signature=[size.height,...camera.matrixWorldInverse.elements,height,radius].join(',');
    if(densitySignature.current===signature)return;densitySignature.current=signature;
    const transform=new THREE.Object3D(),color=new THREE.Color(),world=new THREE.Vector3();
    summaries.forEach((summary,index)=>{
      const y=height/2-((summary.start+summary.end)/2-(overview.coordinateOrigin||0))/overview.size*height;
      world.set(radius+.13,y,radius+.015).applyMatrix4(density.current.parent.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const pixelWorld=2*Math.abs(world.z)*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))/Math.max(1,size.height);
      transform.position.set(radius+.13,y,radius+.015);
      // A summary marker has a readable screen footprint; its declared bounds
      // remain the original bin, and exact individual gene bands stay unchanged.
      transform.scale.set(Math.max(.1,pixelWorld*4),Math.max((summary.end-summary.start)/overview.size*height,pixelWorld*2),.025);transform.updateMatrix();
      density.current.setMatrixAt(index,transform.matrix);
      density.current.setColorAt(index,color.setHSL(.43,.65,.36+.25*summary.coverage));
    });
    density.current.instanceMatrix.needsUpdate=true;if(density.current.instanceColor)density.current.instanceColor.needsUpdate=true;density.current.computeBoundingSphere();
  },[summaries,overview.size,overview.coordinateOrigin,height,radius,camera,size.height]);
  useLayoutEffect(()=>{densitySignature.current=null;updateDensity();},[updateDensity]);
  useFrame(updateDensity);
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D(),color=new THREE.Color();
    overview.genes.forEach((gene,index)=>{
      transform.position.set(0,height/2-((gene.start+gene.end)/2-(overview.coordinateOrigin||0))/overview.size*height,radius+.015+index*.0000001);
      transform.scale.set(radius*1.8,(gene.end-gene.start)/overview.size*height,.025);transform.updateMatrix();
      mesh.current.setMatrixAt(index,transform.matrix);
      mesh.current.setColorAt(index,geneRegionColor(overview,gene,index));
      if(border.current){const style=preparedGeneRegionStyle(overview,gene,index);transform.position.z-=.006;transform.scale.x=style?radius*2:0;transform.updateMatrix();border.current.setMatrixAt(index,transform.matrix);border.current.setColorAt(index,color.set(style?.border||'#101820'));}
    });
    mesh.current.instanceMatrix.needsUpdate=true;if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;
    mesh.current.computeBoundingSphere();
    if(border.current){border.current.count=overview.genes.length;border.current.instanceMatrix.needsUpdate=true;if(border.current.instanceColor)border.current.instanceColor.needsUpdate=true;border.current.computeBoundingSphere();}
  },[overview,height,radius]);
  return <group><instancedMesh ref={mesh} args={[undefined,undefined,overview.genes.length]} userData={{diagnosticRole:'atlas-gene-region',trackId:overview.track?.id,recordIds:overview.genes.map(gene=>gene.name),pinchChromosome:{name:chromosome.name,size:chromosome.size,height,axisCenter:0,anchorDepth:ATLAS_PINCH_DEPTH}}}
    onPointerOver={event=>{event.stopPropagation();const gene=overview.genes[event.instanceId];if(gene)onHover({...gene,kind:'Gene region',chrom:overview.chrom,genome:overview.genome,description:`${overview.track?.label||'Gene annotation'} · gene identity colors, not expression. ${overview.identityColorPolicy?.meaning||''} ${overview.truncated?'Partial annotation; unobserved regions are unknown.':''}`});}}
    onPointerOut={()=>onHover(null)}
    onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();const gene=overview.genes[event.instanceId];onHover(null);if(framingActivation(event))onChromosome(chromosome);else if(gene)onSelect?.({...gene,kind:'genes',chrom:overview.chrom,genome:overview.genome},{world:event.point.toArray()});}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial roughness={.45}/>
  </instancedMesh>
  {overview.regionColors?.length>0&&<instancedMesh ref={border} args={[undefined,undefined,overview.genes.length]} raycast={()=>null} userData={{diagnosticRole:'gene-identity-border'}}><boxGeometry args={[1,1,1]}/><meshBasicMaterial/></instancedMesh>}
  {summaries.length>0&&<instancedMesh ref={density} args={[undefined,undefined,summaries.length]} userData={{diagnosticRole:'atlas-gene-density-summary',trackId:overview.track?.id,recordIds:summaries.map(summary=>summary.id),pinchChromosome:{name:chromosome.name,size:chromosome.size,height,axisCenter:0,anchorDepth:ATLAS_PINCH_DEPTH}}}
    onPointerOver={event=>{event.stopPropagation();const summary=summaries[event.instanceId];if(summary)onHover(summary);}}
    onPointerOut={()=>onHover(null)}
    onClick={event=>{if(secondaryPointerActivation(event))return;event.stopPropagation();onHover(null);const summary=summaries[event.instanceId];if(framingActivation(event))onChromosome(chromosome);else if(summary)onSelect?.(summary,{world:event.point.toArray(),candidates:[...new Set(event.intersections.filter(hit=>hit.object===event.object).map(hit=>hit.instanceId))].map(index=>summaries[index]).filter(Boolean)});}}>
    <boxGeometry args={[1,1,1]}/><meshBasicMaterial/>
  </instancedMesh>}</group>;
}
export default React.memo(AtlasGeneBands);
