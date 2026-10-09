import { IUPAC_COMPLEMENT } from './coordinate-model.js';
const validInterval=value=>value&&Number.isFinite(value.start)&&Number.isFinite(value.end)&&value.start>=0&&value.end>value.start;
const rc=text=>[...text].reverse().map(base=>IUPAC_COMPLEMENT[base]||'N').join('');

/** Ascending genomic intervals plus declared strand; no implicit Cas9/PAM for imported records. */
export function guideGeometry(guide) {
  if(!guide||typeof guide.sequence!=='string'||!guide.sequence.length||!['+','-'].includes(guide.strand))return null;
  let binding=guide.guideInterval||guide.guide;
  if(!validInterval(binding)) {
    if(!Number.isFinite(guide.position)||guide.position<0)return null;
    // A legacy/imported bare position is only a declared guide anchor, not an inferred 23-bp nuclease footprint.
    binding={start:guide.position,end:guide.position+guide.sequence.length};
  }
  if(binding.end-binding.start!==guide.sequence.length)return null;
  const pam=validInterval(guide.pamInterval)?guide.pamInterval:null;
  if(pam && (typeof guide.pam!=='string'||pam.end-pam.start!==guide.pam.length))return null;
  const site={start:Math.min(binding.start,pam?.start??binding.start),end:Math.max(binding.end,pam?.end??binding.end)};
  return {guide:{...binding},pam:pam?{...pam}:null,site,strand:guide.strand,nuclease:guide.nuclease||null,
    mapping:guide.guideInterval||guide.guide?'declared-intervals':'position-only; PAM geometry unknown'};
}

export function guideReferenceMatch(guide,geometry,reference) {
  if(!geometry||!reference?.sequence||geometry.site.start<reference.start||geometry.site.end>reference.start+reference.sequence.length)return {status:'unavailable',description:'Reference coverage unavailable; binding is unverified.'};
  const oriented=interval=>{const text=reference.sequence.slice(interval.start-reference.start,interval.end-reference.start).toUpperCase();return geometry.strand==='-'?rc(text):text;};
  if(oriented(geometry.guide)!==guide.sequence.toUpperCase())return {status:'mismatch',description:'Schematic only: supplied guide does not match the displayed sequence.'};
  if(!geometry.pam)return {status:'guide-only',description:'Guide sequence matches; PAM/nuclease geometry and function remain unverified.'};
  if(oriented(geometry.pam)!==guide.pam.toUpperCase())return {status:'mismatch',description:'Schematic only: supplied PAM does not match the displayed sequence.'};
  return {status:'matched',description:'Declared guide and PAM intervals match the displayed sequence; function and genome-wide specificity remain unverified.'};
}
