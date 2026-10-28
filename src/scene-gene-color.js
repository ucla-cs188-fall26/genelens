import * as THREE from 'three';

// Consume already-prepared identity metadata only. Complete-source sorting and
// contrast assignment belong to the funded overview producer, never render.
export function preparedGeneRegionStyle(overview,gene,index){
  const style=overview.regionColors?.[index];
  return typeof style?.identity==='string'&&style.identity===gene.sourceIdentity&&typeof style.color==='string'&&style.color.length===7&&typeof style.border==='string'&&style.border.length===7&&/^#[0-9a-f]{6}$/i.test(style.color)&&/^#[0-9a-f]{6}$/i.test(style.border)?style:null;
}
export function geneRegionColor(overview,gene,index){
  const style=preparedGeneRegionStyle(overview,gene,index);
  return style?new THREE.Color(style.color):geneColor(gene.sourceIdentity||gene.name);
}

export function geneColor(name){
  let hash=2166136261;
  for(const letter of String(name))hash=Math.imul(hash^letter.charCodeAt(0),16777619);
  return new THREE.Color().setHSL((hash>>>0)%360/360,.58,.58);
}
