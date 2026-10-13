import React,{useLayoutEffect,useRef} from 'react';
import * as THREE from 'three';
import {ATLAS_PINCH_DEPTH} from '../shared/genomic-pinch.js';

function AtlasGeneBands({overview,height,radius,onHover,onSelect,onChromosome,chromosome}){
  const mesh=useRef();
  useLayoutEffect(()=>{
    const transform=new THREE.Object3D(),color=new THREE.Color();
    overview.genes.forEach((gene,index)=>{
      transform.position.set(0,height/2-(gene.start+gene.end)/2/overview.size*height,radius+.015+index*.0000001);
      transform.scale.set(radius*1.8,(gene.end-gene.start)/overview.size*height,.025);transform.updateMatrix();
      mesh.current.setMatrixAt(index,transform.matrix);
      let hash=2166136261;for(const letter of String(gene.name))hash=Math.imul(hash^letter.charCodeAt(0),16777619);
      mesh.current.setColorAt(index,color.setHSL((hash>>>0)%360/360,.58,.58));
    });
    mesh.current.instanceMatrix.needsUpdate=true;if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;
    mesh.current.computeBoundingSphere();
  },[overview,height,radius]);
  return <instancedMesh ref={mesh} args={[undefined,undefined,overview.genes.length]} userData={{diagnosticRole:'atlas-gene-region',trackId:overview.track?.id,recordIds:overview.genes.map(gene=>gene.name),pinchChromosome:{name:chromosome.name,size:chromosome.size,height,axisCenter:0,anchorDepth:ATLAS_PINCH_DEPTH}}}
    onPointerOver={event=>{event.stopPropagation();const gene=overview.genes[event.instanceId];if(gene)onHover({...gene,kind:'Gene region',chrom:overview.chrom,genome:overview.genome,description:`${overview.track?.label||'Gene annotation'} · gene identity colors, not expression. ${overview.truncated?'Partial annotation; unobserved regions are unknown.':''}`});}}
    onPointerOut={()=>onHover(null)}
    onClick={event=>{event.stopPropagation();const gene=overview.genes[event.instanceId];onHover(null);if(event.ctrlKey)onChromosome(chromosome);else if(gene)onSelect?.({...gene,kind:'genes',chrom:overview.chrom,genome:overview.genome},{world:event.point.toArray()});}}>
    <boxGeometry args={[1,1,1]}/><meshStandardMaterial roughness={.45}/>
  </instancedMesh>;
}
export default React.memo(AtlasGeneBands);
