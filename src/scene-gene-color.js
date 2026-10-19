import * as THREE from 'three';

export function geneColor(name){
  let hash=2166136261;
  for(const letter of String(name))hash=Math.imul(hash^letter.charCodeAt(0),16777619);
  return new THREE.Color().setHSL((hash>>>0)%360/360,.58,.58);
}
