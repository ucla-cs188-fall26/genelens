import {dna,reverseComplement} from '../shared/model.js';
export function compatibility(guide,person,minEfficiency=0){
 if(!Number.isFinite(guide.efficiency)||guide.efficiency<minEfficiency)return false;
 if(Array.isArray(guide.compatibleIndividuals))return guide.compatibleIndividuals.includes(person.id);
 if(person.compatibility&&typeof person.compatibility[guide.id]==='boolean')return person.compatibility[guide.id];
 if(typeof person.sequence!=='string')throw new Error('Supply per-individual sequences, compatibility maps, or compatibleIndividuals for every guide.');
 if(person.chrom && guide.chrom && person.chrom!==guide.chrom)return false;
 const referenceStart=person.start??0,position=guide.position-referenceStart,index=Math.round(position);if(!Number.isInteger(position)||index<0||index+23>person.sequence.length)return false;
 let target=dna(person.sequence).slice(index,index+23);if(guide.strand==='-')target=reverseComplement(target);
 return target.slice(0,20)===dna(guide.sequence)&&/^[ACGT]GG$/.test(target.slice(20,23));
}
