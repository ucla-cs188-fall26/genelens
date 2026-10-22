import {IUPAC_COMPLEMENT} from './coordinate-model.js';
import {orientedBackground,profileScoreDistributionWork,profileWeights,adjustedProfilePValue} from './motif-statistics.js';
const BASES=['A','C','G','T'];
const SYMBOLS={A:'A',C:'C',G:'G',T:'T',R:'AG',Y:'CT',S:'CG',W:'AT',K:'GT',M:'AC',B:'CGT',D:'AGT',H:'ACT',V:'ACG',N:'ACGT'};
const complement=sequence=>[...sequence].reverse().map(base=>IUPAC_COMPLEMENT[base]).join('');
export const MOTIF_ENGINE_VERSION='biolens-profile-dp-2';

function validate(sequence,options){
  if(typeof sequence!=='string'||sequence.length>100000||/[^ACGTRYSWKMBDHVN]/i.test(sequence))throw new Error('Motif scope must contain at most 100,000 IUPAC DNA bases.');
  const {motifs,cap,background}=options;
  if(!Array.isArray(motifs)||motifs.length>100||new Set(motifs.map(motif=>motif.id)).size!==motifs.length||!Number.isInteger(cap)||cap<1||cap>10000)throw new Error('Choose up to 100 distinct motifs and an output cap of 1–10,000.');
  if(!BASES.every(base=>Number.isFinite(background[base])&&background[base]>0)||Math.abs(BASES.reduce((sum,base)=>sum+background[base],0)-1)>1e-6)throw new Error('Background probabilities must be positive and sum to 1.');
  for(const motif of motifs){const width=motif.profile?.length||motif.pattern?.length;
    if(!width||width>100||!motif.id||(!motif.profile&&/[^ACGTRYSWKMBDHVN]/i.test(motif.pattern)))throw new Error('Invalid bounded motif.');
    if(motif.profile&&motif.profile.some(row=>!BASES.every(base=>Number.isFinite(row[base])&&row[base]>=0)||Math.abs(BASES.reduce((sum,base)=>sum+row[base],0)-1)>1e-6))throw new Error('Profile columns must be normalized probabilities.');
    if(motif.threshold!=null&&!Number.isFinite(motif.threshold)||motif.pValueThreshold!=null&&(!Number.isFinite(motif.pValueThreshold)||motif.pValueThreshold<0||motif.pValueThreshold>1))throw new Error('Profile score and p-value thresholds must be finite; p-value thresholds must be between 0 and 1.');
  }
  if(motifs.reduce((sum,motif)=>sum+Math.max(0,sequence.length-(motif.profile?.length||motif.pattern.length)+1),0)>1000000)throw new Error('Selected motif batch exceeds 1,000,000 model windows. Select fewer profiles or a smaller sequence scope; unselected profiles are not claimed as evaluated.');
}
function changedRegion(before,after){
  let prefix=0;while(prefix<Math.min(before.length,after.length)&&before[prefix]===after[prefix])prefix++;
  let suffix=0;while(suffix<Math.min(before.length-prefix,after.length-prefix)&&before.at(-suffix-1)===after.at(-suffix-1))suffix++;
  return {prefix,suffix,delta:after.length-before.length};
}

export const MOTIF_SCAN_WORK_QUANTUM=2048;
export function createMotifScanner(){
  return scannerFromSnapshot(null,new Map());
}
// Only a completed scanner can create this private seed. Arrays are shared
// read-only: every scan allocates new arrays and only commits its own snapshot.
function scannerFromSnapshot(previous,distributionCache){
  let serial=0;
  function scanWork(input,options={}, {workQuantum=MOTIF_SCAN_WORK_QUANTUM,isCurrent=()=>true}={}){
    if(!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>MOTIF_SCAN_WORK_QUANTUM||typeof isCurrent!=='function')throw new RangeError('Invalid bounded motif work quantum or current predicate.');
    const generation=++serial;
    const current=()=>{if(generation!==serial||isCurrent()!==true||generation!==serial)throw new DOMException('Motif work scope retired.','AbortError');};
    return work(input,options,{workQuantum,current});
  }
  function* work(input,{motifs=[],cap=1000,background={A:.25,C:.25,G:.25,T:.25},threshold=0,pValueThreshold=1}={}, {workQuantum,current}){
    current();
    validate(input,{motifs,cap,background});const sequence=input.toUpperCase();
    if(!Number.isFinite(threshold)||!Number.isFinite(pValueThreshold)||pValueThreshold<0||pValueThreshold>1)throw new Error('Invalid motif score or p-value threshold.');
    const base=previous,stagedCache=new Map(distributionCache);
    function* distribution(profile,bg){
      const key=JSON.stringify([profile,bg]);if(stagedCache.has(key))return stagedCache.get(key);
      const iterator=profileScoreDistributionWork(profile,bg,{workQuantum});let value;
      try{for(;;){current();const step=iterator.next();if(step.done){value=step.value;break;}yield step.value;}}
      finally{iterator.return();}
      current();stagedCache.set(key,value);while(stagedCache.size>16)stagedCache.delete(stagedCache.keys().next().value);return value;
    }
    const parameterKey=JSON.stringify([motifs,background,threshold,pValueThreshold]);
    const compatible=base?.parameterKey===parameterKey;
    const edit=compatible?changedRegion(base.sequence,sequence):null;
    const arrays=[],models=[],hits=[];let windows=0,evaluated=0,skipped=0,total=0,profileTests=0,rescanned=0,reused=0;
    for(let modelIndex=0;modelIndex<motifs.length;modelIndex++){
      const motif=motifs[modelIndex],width=motif.profile?.length||motif.pattern.length,length=Math.max(0,sequence.length-width+1),prior=compatible?base.arrays[modelIndex]:null;
      const plus=new Float64Array(length),minus=new Float64Array(length),valid=new Uint8Array(length);
      let strands=null;
      if(motif.profile&&length){
        strands=[];
        for(const strand of ['+','-']){
          const bg=orientedBackground(background,strand),weights=profileWeights(motif.profile,bg),scores=yield* distribution(motif.profile,bg);
          strands.push({weights,distribution:scores});
        }
      }
      const affectedStart=edit?Math.max(0,edit.prefix-width+1):0,affectedEnd=edit?Math.min(length,sequence.length-edit.suffix):length;
      let modelEvaluated=0,units=0;
      for(let start=0;start<length;start++){
        const oldStart=edit&&start>=affectedEnd?start-edit.delta:start;
        if(prior&&(start<affectedStart||start>=affectedEnd)&&oldStart>=0&&oldStart<prior.valid.length){plus[start]=prior.plus[oldStart];minus[start]=prior.minus[oldStart];valid[start]=prior.valid[oldStart];reused++;}
        else{
          rescanned++;const word=sequence.slice(start,start+width);
          if(/[^ACGT]/.test(word)){plus[start]=minus[start]=NaN;}
          else{
            valid[start]=1;const reversed=complement(word);
            if(motif.profile){plus[start]=[...word].reduce((score,base,i)=>score+strands[0].weights[i][base],0);minus[start]=[...reversed].reduce((score,base,i)=>score+strands[1].weights[i][base],0);}
            else{const pattern=motif.pattern.toUpperCase();plus[start]=[...word].every((base,i)=>SYMBOLS[pattern[i]].includes(base))?0:-Infinity;minus[start]=[...reversed].every((base,i)=>SYMBOLS[pattern[i]].includes(base))?0:-Infinity;}
          }
        }
        if(valid[start])modelEvaluated++;
        if(++units===workQuantum){yield {phase:'score',modelIndex,index:start,units};units=0;current();}
      }
      if(units){yield {phase:'score',modelIndex,index:length-1,units};current();}
      windows+=length;evaluated+=modelEvaluated;skipped+=length-modelEvaluated;if(motif.profile)profileTests+=modelEvaluated*2;
      arrays.push({plus,minus,valid});models.push({motif,width,strands});
    }
    // Family counts retain the COMPLETE scope, independent of caps/reuse.
    for(let index=0;index<models.length;index++){
      const {motif,width,strands}=models[index],scores=arrays[index];let units=0;
      for(let start=0;start<scores.valid.length;start++){
        const below=motif.profile?scores.plus[start]<(motif.threshold??threshold)&&scores.minus[start]<(motif.threshold??threshold):scores.plus[start]!==0&&scores.minus[start]!==0;
        if(scores.valid[start]&&!below){
          const matches=[];
          for(const [direction,strand] of ['+','-'].entries()){
            const score=direction?scores.minus[start]:scores.plus[start];
            if(motif.profile&&score<(motif.threshold??threshold))continue;
            const pValue=motif.profile?strands[direction].distribution.upperTail(score):null;
            if(motif.profile?score>=(motif.threshold??threshold)&&pValue<=(motif.pValueThreshold??pValueThreshold):score===0)matches.push({strand,score:motif.profile?score:null,pValue,adjustedPValue:adjustedProfilePValue(pValue,profileTests)});
          }
          if(matches.length){total++;if(hits.length<cap){const best=matches.slice().sort((a,b)=>(b.score??0)-(a.score??0))[0];hits.push({id:`${motif.id}:${start}`,name:motif.id,label:motif.name||motif.id,start,end:start+width,strand:matches.length===2?'±':matches[0].strand,strands:matches.map(match=>match.strand),strandScores:matches,score:best.score,pValue:best.pValue,adjustedPValue:best.adjustedPValue,type:motif.profile?'profile-log-odds':'iupac-exact',profileVersion:motif.version||null,source:motif.sourceUrl||null});}}
        }
        if(++units===workQuantum){yield {phase:'report',modelIndex:index,index:start,units};units=0;current();}
      }
      if(units){yield {phase:'report',modelIndex:index,index:scores.valid.length-1,units};current();}
    }
    current();distributionCache=stagedCache;previous={sequence,parameterKey,arrays};
    return {hits,total,capped:total>cap,coverage:{windows,evaluated,skipped,ambiguityPolicy:'skip any window containing non-ACGT input'},background,threshold,
      significance:profileTests?'Conservative approximate p-value upper bounds from zero-order profile-score distributions (0.01-bit bins); Bonferroni adjusted p over all evaluated profile/position/strand tests. Not FIMO q-values.':'Not calculated for exact/IUPAC patterns.',
      statisticalScope:{profileTests,correction:'Bonferroni family-wise error bound',distribution:'floor-binned 0.01-bit scores; conservative tail bound',qValues:'not calculated',outputCapAffectsStatistics:false},
      incremental:{mode:compatible?'edit-local':'full',rescannedWindows:rescanned,reusedWindows:reused,changedRegion:edit?{start:edit.prefix,end:sequence.length-edit.suffix,delta:edit.delta}:null},scope:'entire supplied sequence',engine:MOTIF_ENGINE_VERSION};
  }
  return {scan(input,options){const iterator=scanWork(input,options);for(;;){const step=iterator.next();if(step.done)return step.value;}},scanWork,fork:()=>scannerFromSnapshot(previous,new Map(distributionCache))};
}
