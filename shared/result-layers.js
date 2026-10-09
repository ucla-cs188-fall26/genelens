import { analysisCurrency } from './analysis-run.js';
import { reverseComplement } from './automatic-analysis.js';

// Adapters for known output contracts only. Scenario coordinates and imported
// example positions are never treated as validated genomic observations.
export function resultLayers(record, state) {
  const run=record?.manifest, output=record?.result;
  if(!run||run.status!=='completed'||analysisCurrency(run,state)!=='current'||run.inputs.sequence!==state.sequence)return [];
  const features=[];
  const interval=(start,end)=>Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=state.sequence.length;
  const add=(item,start,end,strand,kind,name)=>features.push({...item,id:`${run.id}:${features.length}`,runId:run.id,start:state.start+start,end:state.start+end,strand,kind,name,domain:'project',genome:state.genome,chrom:state.chrom,workingRange:{start,end},anchor:{domain:'project',kind:'interval',start,end},description:`Predicted ${kind}; immutable run ${run.id}. Not experimental evidence.`});
  if(run.module==='motif') {
    for(const hit of output?.hits||[])if(interval(hit.start,hit.end)&&['+','-'].includes(hit.strand)) {
      const sequence=state.sequence.slice(hit.start,hit.end);
      if(hit.sequence!==(hit.strand==='-'?reverseComplement(sequence):sequence))continue;
      add(hit,hit.start,hit.end,hit.strand,'Motif match',output.pattern||run.inputs.pattern);
    }
  } else if(['primer','multiplex-pcr'].includes(run.module)) {
    for(const pair of output?.selected||[]) {
      if(!interval(pair.start,pair.end)||!pair.forward||!pair.reverse)continue;
      const forwardEnd=pair.start+pair.forward.length,reverseStart=pair.end-pair.reverse.length;
      if(forwardEnd>reverseStart||state.sequence.slice(pair.start,forwardEnd)!==pair.forward||reverseComplement(state.sequence.slice(reverseStart,pair.end))!==pair.reverse)continue;
      add(pair,pair.start,pair.end,'.','Amplicon',`${pair.id} amplicon`);
      add(pair,pair.start,forwardEnd,'+','Primer binding site',`${pair.id} forward`);
      add(pair,reverseStart,pair.end,'-','Primer binding site',`${pair.id} reverse`);
    }
  }
  return features.length?[{id:`result:${run.id}`,label:`${run.module} · run ${run.id.slice(0,8)}`,kind:'custom',source:'Recorded local analysis',status:'complete',valueKind:'predicted',runId:run.id,features}]:[];
}
