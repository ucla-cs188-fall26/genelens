import { analysisCurrency,successfulAnalysisOutput } from './analysis-run.js';
import { reverseComplement } from './automatic-analysis.js';
// Legacy start0/end0 analysis targets use absolute display coordinates, even
// for project space. Annotation {domain,start,end} local offsets are different.
export const ANALYSIS_ANCHOR_SCHEMA = 'biolens-analysis-display-interval-v1';

export const RESULT_ADAPTERS = Object.freeze({
  'crispr':'oriented-guide-sites','minimal-guides':'oriented-guide-sites','multiplex-crispr':'oriented-guide-sites','population-crispr':'oriented-guide-sites',
  primer:'paired-sites', 'multiplex-pcr':'paired-sites', motif:'sequence-intervals',
  codon:'sequence-proposal', assembly:'sequence-proposal',
  knockout:'declared-source-anchors', 'variant-panel':'declared-source-anchors', regulatory:'declared-source-anchors',
  metabolic:'nonspatial-fluxes',sequencing:'nonspatial-allocation',haplotype:'nonspatial-binary-haplotypes',breeding:'nonspatial-cross-plan',ancestry:'nonspatial-population-likelihoods',
  rare:'declared-source-anchors',tissue:'declared-source-anchors',nanopore:'separate-synthetic-coordinate-space',
});
export function resultPresentation(module) {
  const adapter=RESULT_ADAPTERS[module]||'unsupported';
  return {adapter,spatial:!adapter.startsWith('nonspatial')&&!['sequence-proposal','unsupported'].includes(adapter),note:adapter==='declared-source-anchors'?'Only explicit source anchors are locatable; identifiers do not establish genomic coordinates.':adapter==='separate-synthetic-coordinate-space'?'Synthetic reads/hypotheses require their own run-specific reference; never overlay the current genome.':adapter.startsWith('nonspatial')?'This output has no genomic coordinate contract; keep its analysis view.':'Mapping and source compatibility must be validated before presentation.'};
}

function anchoredOutputs(run,output) {
  const input=run.inputs||{},byId=(items,id)=>{const matches=(items||[]).filter(item=>item.id===id||item.gene===id);return matches.length===1?matches[0]:null;};
  if(run.module==='variant-panel')return (output.selected||[]).map(item=>byId(input.snps,item.id)).filter(Boolean);
  if(run.module==='knockout')return (output.selected||[]).map(id=>byId(input.genes,id)).filter(Boolean);
  if(run.module==='regulatory')return (output.interventions||[]).map(item=>{const node=byId(input.nodes,item.node);return node?{...node,intervention:item}:null;}).filter(Boolean);
  // These are explicit input-context links, not invented locations for outcomes.
  if(run.module==='rare')return input.cases||[];
  if(run.module==='tissue')return input.patient?.candidate_genes||[];
  return [];
}

// Adapters for known output contracts only. Scenario coordinates and imported
// example positions are never treated as validated genomic observations.
export function resultLayers(record, state) {
  const run=record?.manifest, output=record?.result;
  if(!run||run.status!=='completed'||!successfulAnalysisOutput(output)||analysisCurrency(run,state)!=='current')return [];
  const features=[];
  const interval=(start,end)=>Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&end>start&&end<=state.sequence.length;
  const add=(item,start,end,strand,kind,name)=>features.push({...item,id:`${run.id}:${features.length}`,runId:run.id,start:state.start+start,end:state.start+end,strand,kind,name,domain:'project',genome:state.genome,chrom:state.chrom,workingRange:{start,end},anchor:{domain:'project',kind:'interval',start,end},description:`Predicted ${kind}; immutable run ${run.id}. Not experimental evidence.`});
  if(RESULT_ADAPTERS[run.module]==='declared-source-anchors') {
    for(const item of anchoredOutputs(run,output)) {
      const a=item.anchor;
      if(a?.schema&&a.schema!==ANALYSIS_ANCHOR_SCHEMA)continue;
      if(!a||a.assembly!==state.genome||a.contig!==state.chrom||!Number.isSafeInteger(a.start0)||!Number.isSafeInteger(a.end0)||a.end0<=a.start0||a.start0<state.start||a.end0>state.start+state.sequence.length)continue;
      const project=a.coordinateDomain==='project'&&a.revision&&a.revision===state.sequenceRevision?.id;
      const reference=a.coordinateDomain==='reference'&&state.reference===state.sequence;
      if(!project&&!reference)continue;
      features.push({id:`${run.id}:${features.length}`,runId:run.id,start:a.start0,end:a.end0,strand:a.strand||'.',kind:'Declared source link',name:item.id||item.gene||item.name||'Source entity',anchor:{...a,schema:ANALYSIS_ANCHOR_SCHEMA},domain:project?'project':'reference',genome:state.genome,chrom:state.chrom,description:'User-supplied source anchor; links input context, not measured biological effect.',details:item});
    }
  } else if(RESULT_ADAPTERS[run.module]==='oriented-guide-sites'&&run.scope==='sequence') {
    for(const guide of output?.selected||[]) {
      const g=guide.guideInterval,p=guide.pamInterval;
      if(guide.chrom!==state.chrom||!['+','-'].includes(guide.strand)||!g||!p)continue;
      const gs=g.start-state.start,ge=g.end-state.start,ps=p.start-state.start,pe=p.end-state.start;
      if(!interval(gs,ge)||!interval(ps,pe)||!(ge===ps||pe===gs))continue;
      const orient=sequence=>guide.strand==='-'?reverseComplement(sequence):sequence;
      if(orient(state.sequence.slice(gs,ge))!==guide.sequence||orient(state.sequence.slice(ps,pe))!==guide.pam)continue;
      add({...guide,sourceRecordId:guide.id},gs,ge,guide.strand,'Guide target',guide.id);
      add({...guide,sourceRecordId:guide.id},ps,pe,guide.strand,'Guide PAM',`${guide.id} PAM`);
    }
  } else if(run.module==='motif'&&run.inputs.sequence===state.sequence) {
    for(const hit of output?.hits||[])if(interval(hit.start,hit.end)&&['+','-'].includes(hit.strand)) {
      const sequence=state.sequence.slice(hit.start,hit.end);
      if(hit.sequence!==(hit.strand==='-'?reverseComplement(sequence):sequence))continue;
      add(hit,hit.start,hit.end,hit.strand,'Motif match',output.pattern||run.inputs.pattern);
    }
  } else if(['primer','multiplex-pcr'].includes(run.module)&&run.inputs.sequence===state.sequence) {
    for(const pair of output?.selected||[]) {
      if(!interval(pair.start,pair.end)||!pair.forward||!pair.reverse)continue;
      const forwardEnd=pair.start+pair.forward.length,reverseStart=pair.end-pair.reverse.length;
      if(forwardEnd>reverseStart||state.sequence.slice(pair.start,forwardEnd)!==pair.forward||reverseComplement(state.sequence.slice(reverseStart,pair.end))!==pair.reverse)continue;
      add(pair,pair.start,pair.end,'.','Amplicon',`${pair.id} amplicon`);
      add(pair,pair.start,forwardEnd,'+','Primer binding site',`${pair.id} forward`);
      add(pair,reverseStart,pair.end,'-','Primer binding site',`${pair.id} reverse`);
    }
  }
  const guideLayer=RESULT_ADAPTERS[run.module]==='oriented-guide-sites';
  return features.length?[{id:`result:${run.id}`,label:`${run.module} · run ${run.id.slice(0,8)}`,kind:guideLayer?'crispr':'custom',presentation:guideLayer?'guide-binding-sites':'intervals',source:'Recorded local analysis',status:'complete',valueKind:'predicted',runId:run.id,features}]:[];
}
