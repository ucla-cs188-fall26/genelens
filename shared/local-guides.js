import { IUPAC_COMPLEMENT } from './coordinate-model.js';

const alphabet={A:'A',C:'C',G:'G',T:'T',R:'AG',Y:'CT',S:'CG',W:'AT',K:'GT',M:'AC',B:'CGT',D:'AGT',H:'ACT',V:'ACG',N:'ACGT'};
export const GUIDE_CONFIGURATIONS=[
  {id:'spcas9',label:'SpCas9',pam:'NGG',pamSide:'3prime',length:20,source:'https://www.neb.com/en/-/media/nebus/files/brochures/genome_editing_brochure.pdf'},
  {id:'lbcas12a',label:'Lba Cas12a',pam:'TTTV',pamSide:'5prime',length:20,source:'https://www.neb.com/faqs/how-do-i-design-a-guide-rna-for-use-with-engen-lba-cas12a'},
];

/** Bounded local geometry, not a nuclease activity or off-target predictor. */
export function guideCandidates(sequence,options={}) {
  const work=guideCandidatesWork(sequence,options);let step;do{step=work.next();}while(!step.done);return step.value;
}
export function* guideCandidatesWork(sequence,options={}, {workQuantum=2048,isCurrent=()=>true}={}) {
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1)throw new Error('Work quantum must be a positive safe integer.');
  const current=()=>{if(isCurrent()!==true)throw new DOMException('Guide work retired.','AbortError');};
  let units=0,phase;
  const tick=next=>{phase=next;if(++units<workQuantum)return null;current();const receipt={phase,units};units=0;return receipt;};
  current();
  if(typeof sequence!=='string'||sequence.length>100000||/[^ACGTRYSWKMBDHVN]/i.test(sequence))throw new Error('Local guide discovery requires at most 100,000 IUPAC DNA bases.');
  sequence=sequence.toUpperCase();
  const {cap=500,pam='NGG',length=20,pamSide='3prime',label='SpCas9',target=null}=options;
  const pattern=typeof pam==='string'?pam.toUpperCase():'';
  if(!pattern||pattern.length>12||/[^ACGTRYSWKMBDHVN]/.test(pattern))throw new Error('PAM must contain 1–12 IUPAC DNA symbols.');
  if(!Number.isInteger(length)||length<15||length>35)throw new Error('Guide length must be 15–35 bases.');
  if(!['5prime','3prime'].includes(pamSide))throw new Error('Choose a 5-prime or 3-prime PAM.');
  if(!Number.isInteger(cap)||cap<1||cap>10000)throw new Error('Guide output cap must be 1–10,000.');
  if(target&&(!Number.isInteger(target.start)||!Number.isInteger(target.end)||target.start<0||target.end<=target.start||target.end>sequence.length))throw new Error('Guide target must be a nonempty interval inside the supplied sequence.');
  const candidates=[];let total=0,evaluated=0,skipped=0,windows=0;
  const width=length+pattern.length;
  for(const strand of ['+','-']) {
    let text=sequence;
    if(strand==='-'){
      const letters=[];
      for(let index=sequence.length-1;index>=0;index--){letters.push(IUPAC_COMPLEMENT[sequence[index]]);const receipt=tick('guide-reverse');if(receipt){yield receipt;current();}}
      text=letters.join('');
    }
    const interval=(start,end)=>strand==='+'?{start,end}:{start:text.length-end,end:text.length-start};
    for(let i=0;i+width<=text.length;i++) {
      const receipt=tick('guide-window');if(receipt){yield receipt;current();}
      const guideStart=i+(pamSide==='5prime'?pattern.length:0),pamStart=i+(pamSide==='3prime'?length:0);
      const guideInterval=interval(guideStart,guideStart+length);
      // A selected target restricts guide overlap; PAM/flanks may lie outside it.
      if(target&&(guideInterval.start>=target.end||guideInterval.end<=target.start))continue;
      windows++;
      const guide=text.slice(guideStart,guideStart+length),match=text.slice(pamStart,pamStart+pattern.length);
      if(/[^ACGT]/.test(guide+match)){skipped++;continue;}
      evaluated++;
      if(![...match].every((base,index)=>alphabet[pattern[index]].includes(base)))continue;
      total++;
      const reporting=tick('guide-report');if(reporting){yield reporting;current();}
      if(candidates.length<cap)candidates.push({id:`guide:${strand}:${i}`,sequence:guide,pam:match,strand,guide:guideInterval,pamInterval:interval(pamStart,pamStart+pattern.length),...interval(i,i+width),gc:[...guide].filter(base=>base==='G'||base==='C').length/length,configuration:{label,pam:pattern,pamSide,length}});
    }
  }
  current();if(units){yield {phase,units};current();}
  return {status:'ready',candidates,total,capped:total>cap,complete:total<=cap,enumerationComplete:true,nuclease:`${label} / ${pattern}`,configuration:{label,pam:pattern,pamSide,length},target,scope:target?'Guides overlapping the selected target within supplied sequence; no unloaded flanks searched.':'supplied sequence only',coverage:{windows,evaluated,skipped,ambiguityPolicy:'Skip guide/PAM windows containing ambiguous or unknown bases.'},method:'Exhaustive local IUPAC PAM matching on both strands; GC fraction only, no activity score.',specificity:'Genome-wide uniqueness unknown; no efficiency prediction or optimization performed.'};
}
