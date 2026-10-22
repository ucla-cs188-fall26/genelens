const BASES=['A','C','G','T'];
const COMPLEMENT={A:'T',C:'G',G:'C',T:'A'};

export function orientedBackground(background,strand='+') {
  return Object.fromEntries(BASES.map(base=>[base,background[strand==='-'?COMPLEMENT[base]:base]]));
}

/** Null tail under independent bases. Integer bins are floored; tail threshold is
 * lowered by width bins, so returned probabilities conservatively bound the
 * unrounded score tail. This is our scanner, not an invocation of FIMO. */
export const PROFILE_DP_WORK_QUANTUM=2048;
export function profileScoreDistribution(profile,background,{resolution=100,maxStates=200000}={}) {
  const work=profileScoreDistributionWork(profile,background,{resolution,maxStates});
  for(;;){const step=work.next();if(step.done)return step.value;}
}

/** Same ordered arithmetic as the synchronous API; only the caller decides when
 * a yielded boundary schedules a macrotask. Partial arrays never escape. */
export function* profileScoreDistributionWork(profile,background,{resolution=100,maxStates=200000,workQuantum=PROFILE_DP_WORK_QUANTUM}={}) {
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1||workQuantum>PROFILE_DP_WORK_QUANTUM)throw new RangeError('Invalid bounded profile DP work quantum.');
  let units=0,transitionVisits=0,column=0;
  let distribution=new Float64Array([1]),minimum=0;
  for(const row of profile){
    const transitions=BASES.filter(base=>row[base]>0).map(base=>({probability:background[base],score:Math.floor(Math.log2(row[base]/background[base])*resolution)}));
    if(!transitions.length)throw new Error('A profile column must have positive probability.');
    const low=Math.min(...transitions.map(item=>item.score)),high=Math.max(...transitions.map(item=>item.score));
    const length=distribution.length+high-low;
    if(length>maxStates)throw new Error('Profile significance exceeds the bounded score-distribution budget; reduce model width or background extremes.');
    const next=new Float64Array(length);
    for(let index=0;index<distribution.length;index++){
      if(distribution[index])for(const item of transitions){next[index+item.score-low]+=distribution[index]*item.probability;transitionVisits++;}
      if(++units===workQuantum){yield {phase:'distribution',column,index,units,transitionVisits};units=0;transitionVisits=0;}
    }
    distribution=next;minimum+=low;
    column++;
  }
  const tail=new Float64Array(distribution.length+1);
  for(let index=distribution.length-1;index>=0;index--){
    tail[index]=tail[index+1]+distribution[index];
    if(++units===workQuantum){yield {phase:'tail',index,units,transitionVisits};units=0;transitionVisits=0;}
  }
  if(units)yield {phase:'tail',index:-1,units,transitionVisits};
  return {minimum,resolution,width:profile.length,tail,method:'Conservative discretized zero-order null tail; 0.01-bit bins',
    upperTail(score){if(score===-Infinity)return 1;if(!Number.isFinite(score))return null;const cutoff=Math.floor(score*resolution)-profile.length;const index=Math.max(0,cutoff-minimum);return Math.min(1,(index>=tail.length?0:tail[index])+Number.EPSILON*32);}};
}

export function profileWeights(profile,background){return profile.map(row=>Object.fromEntries(BASES.map(base=>[base,Math.log2(row[base]/background[base])])));}

/** Bonferroni is valid for overlapping/dependent tests; not a q-value or FDR estimate. */
export function adjustedProfilePValue(pValue,testCount){return pValue==null?null:Math.min(1,pValue*testCount);}
