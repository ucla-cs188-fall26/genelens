import {humanSequenceTarget} from './human-sequence-target.js';
const guideKinds=new Set(['population-crispr','crispr','minimal-guides','multiplex-crispr']);
export const isGuideResultKind=kind=>guideKinds.has(kind);
/** Display the candidate's declared convention only. This is never source,
 * sequence/PAM verification, guide-start projection or permission to show3D. */
export function guideResultPosition(kind,candidate){
 if(!guideKinds.has(kind)||!candidate||typeof candidate!=='object'||!Object.hasOwn(candidate,'position'))return null;
 if(candidate.positionMeaning!=='site-start')return {label:candidate.positionMeaning==null?'Position convention undeclared':'Declared position convention not interpreted'};
 const position=candidate.position,target=Number.isSafeInteger(position)&&position>=0&&Number.isSafeInteger(position+1)?humanSequenceTarget(position,position+1):null;
 return {label:target?`Declared site start: ${target.label}${typeof candidate.chrom==='string'&&candidate.chrom?` (${candidate.chrom})`:''}`:'Declared site-start position unavailable'};
}
