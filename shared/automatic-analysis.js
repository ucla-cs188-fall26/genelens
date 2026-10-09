import { IUPAC_COMPLEMENT, sequenceRevision, reviseSequence } from './coordinate-model.js';
import { verifiedProteinIdentity } from './protein-context.js';
import {createMotifScanner} from './motif-scanner.js';
import {JASPAR_LIBRARY} from './jaspar-library.js';
import {JASPAR_PRESET} from './jaspar-core-preset.js';
import {guideCandidates} from './local-guides.js';
import {transcriptPrimerCandidates} from './transcript-primers.js';
import {LOCAL_LAYERS,scientificSettings,layerPlan} from './local-layer-state.js';
import {enumerateOrfs,translateCodon,resolveGeneticCode,GENETIC_CODES} from './local-orfs.js';
import {transcriptSelectionKey} from './transcript-selection.js';
export {guideCandidates} from './local-guides.js';

export function prepareAnalysisDraft(state,previous,edit,id='local-draft') {
  const base=previous?.sequence!=null?{...state,sequence:previous.sequence,sequenceRevision:previous.sequenceRevision}:state;
  return {sequence:base.sequence.slice(0,edit.start)+edit.sequence+base.sequence.slice(edit.end),sequenceRevision:reviseSequence(base,edit,id)};
}
export function automaticSource({state,reference,browsingReference=false,draft,owner,range}) {
  if(browsingReference) {
    if(!reference||typeof reference.sequence!=='string'||reference.sequence.length!==reference.end-reference.start||!reference.genome||!reference.chrom)return {state:{...state,sequence:'',reference:'',sequenceRevision:null},range:null,domain:'reference',status:'unavailable'};
    const source={genome:reference.genome,chrom:reference.chrom,start:reference.start,end:reference.end,sequence:reference.sequence,reference:reference.sequence,sequenceRevision:null,sourceManifest:{source:reference.source,fetchedAt:reference.fetchedAt,validated:reference.sourceManifest?.validated===true,geneticCode:reference.sourceManifest?.geneticCode,transl_table:reference.sourceManifest?.transl_table}};
    const selected=range?.domain==='reference'&&range.assembly===reference.genome&&range.contig===reference.chrom?{start:range.start-reference.start,end:range.end-reference.start}:null;
    return {state:source,range:selected,domain:'reference',status:'ready',coverage:{start:reference.start,end:reference.end,scope:'loaded reference tile, not the entire chromosome',boundaryPolicy:'Complete windows inside loaded tile only; sites crossing an unloaded edge are not evaluated.'}};
  }
  const matches=draft&&draft.owner===owner&&draft.genome===state.genome&&draft.chrom===state.chrom&&draft.start===state.start&&draft.sequence!==state.sequence;
  return {state:matches?{...state,sequence:draft.sequence,sequenceRevision:draft.sequenceRevision,draftMappingUnknown:!draft.sequenceRevision}:state,range,domain:'project',status:matches?'draft':'ready'};
}

export const LOCAL_ENGINE_VERSION = 'biolens-local-2';
const bases = 'ACGT';
const symbols = { A:'A', C:'C', G:'G', T:'T', R:'AG', Y:'CT', S:'CG', W:'AT', K:'GT', M:'AC', B:'CGT', D:'AGT', H:'ACT', V:'ACG', N:'ACGT' };
export const reverseComplement = sequence => [...sequence].reverse().map(base => IUPAC_COMPLEMENT[base] || 'N').join('');
export function importProfileCollection(input) {
  if(!input || typeof input.id!=='string'||!input.version||!input.taxon||!Array.isArray(input.motifs)||!input.motifs.length||input.motifs.length>100)throw new Error('A profile collection requires id, version, taxon, and 1–100 motifs.');
  const motifs=input.motifs.map(motif=>{
    if(!/^[A-Za-z0-9_.:-]+$/.test(motif.id||'')||!motif.version)throw new Error('Each profile requires an identifier and version.');
    let profile=motif.profile;
    if(motif.pfm){const lengths=bases.split('').map(base=>motif.pfm[base]?.length);if(!lengths.every(length=>length===lengths[0]&&length>0&&length<=100))throw new Error('PFM must supply equally sized A/C/G/T arrays.');profile=Array.from({length:lengths[0]},(_,i)=>{const counts=bases.split('').map(base=>Number(motif.pfm[base][i]));if(counts.some(count=>!Number.isFinite(count)||count<0))throw new Error('Invalid PFM counts.');const denominator=counts.reduce((a,b)=>a+b,0)+1;return Object.fromEntries(bases.split('').map((base,j)=>[base,(counts[j]+.25)/denominator]));});}
    scanMotifs('',{motifs:[{...motif,profile}]});
    return {...motif,profile,type:'profile-log-odds',threshold:Number.isFinite(motif.threshold)?motif.threshold:0};
  });
  return {id:input.id,version:String(input.version),taxon:String(input.taxon),label:input.label||input.id,source:input.source||'User supplied profile collection',meaning:'Predicted profile matches, not measured binding. Imported count matrices use total pseudocount 1, uniform prior.',motifs};
}
export const MOTIF_COLLECTIONS = [
  { id:'restriction-v1', version:'1', label:'Restriction recognition sequences v1', meaning:'Exact sequence recognition patterns; not measured binding or regulatory profiles.', motifs:[{id:'EcoRI',pattern:'GAATTC'},{id:'BamHI',pattern:'GGATCC'},{id:'HindIII',pattern:'AAGCTT'}] },
  {...JASPAR_LIBRARY,motifs:importProfileCollection({...JASPAR_LIBRARY,motifs:JASPAR_PRESET}).motifs},
  { id:'human-core-v1', version:'1', label:'Human consensus patterns v1 (legacy)', meaning:'Exploratory consensus patterns, not a JASPAR collection or evidence of binding.', motifs:[{id:'TATA-consensus',pattern:'TATAWA'},{id:'E-box-consensus',pattern:'CANNTG'},{id:'CpG-dinucleotide',pattern:'CG'}] },
];
export function motifParameters(settings,collection) {
  const background=settings.background||{A:.25,C:.25,G:.25,T:.25};
  if(!bases.split('').every(base=>Number.isFinite(background[base])&&background[base]>0&&background[base]<1)||Math.abs(bases.split('').reduce((sum,base)=>sum+background[base],0)-1)>1e-6)throw new Error('Motif background A/C/G/T probabilities must each be greater than 0 and less than 1, and sum to 1.');
  const override=settings.profileThreshold!==undefined&&settings.profileThreshold!==null&&settings.profileThreshold!=='';
  const threshold=override?Number(settings.profileThreshold):null;
  if(override&&(!Number.isFinite(threshold)||threshold< -1000||threshold>1000))throw new Error('Profile threshold must be a finite log2-odds score between -1,000 and 1,000, or blank to use collection thresholds.');
  return {background,motifs:collection.motifs.map(motif=>override&&motif.profile?{...motif,threshold}:motif),threshold:0,thresholdPolicy:override?`Global profile log2-odds threshold ${threshold}`:'Declared per-profile thresholds; default log2-odds 0'};
}
function validateSequence(sequence) {
  if (typeof sequence !== 'string' || sequence.length > 100000 || /[^ACGTRYSWKMBDHVN]/i.test(sequence)) throw new Error('Local analysis requires at most 100,000 IUPAC DNA bases.');
  return sequence.toUpperCase();
}
export function sequenceSummary(sequence) {
  sequence = validateSequence(sequence);
  const counts = Object.fromEntries(Object.keys(symbols).map(base => [base,0]));
  for (const base of sequence) counts[base]++;
  const evaluated = bases.split('').reduce((sum,base) => sum + counts[base],0);
  return { length:sequence.length, counts, evaluated, unknown:sequence.length-evaluated, gc:evaluated ? (counts.G+counts.C)/evaluated : null, denominator:'unambiguous A/C/G/T positions' };
}
export function scanMotifs(sequence,options={}) { return createMotifScanner().scan(sequence,options); }
export function compareMotifScans(before,after,state) {
  const mapping=[];for(const segment of sequenceRevision(state).segments)for(let i=0;i<segment.length;i++)mapping.push(segment.referenceStart==null?null:segment.referenceStart+i);
  const sourceIndices=new Map(mapping.flatMap((source,index)=>source==null?[]:[[source,index]]));
  const currentKeys=new Map();for(const hit of after.hits){const sources=mapping.slice(hit.start,hit.end);const key=sources.every(source=>source!=null)?`${hit.name}:${hit.strand}:${sources.join(',')}`:null;if(key)currentKeys.set(key,hit);}
  const retained=new Set(),changes=[];
  for(const hit of before.hits){const sources=Array.from({length:hit.end-hit.start},(_,i)=>state.start+hit.start+i),key=`${hit.name}:${hit.strand}:${sources.join(',')}`,match=currentKeys.get(key);
    if(match){retained.add(match.id);changes.push({type:match.score===hit.score?'retained':'changed-score',before:hit,after:match});}
    else {const indices=sources.map(source=>sourceIndices.get(source));const uncertain=after.capped||indices.some(index=>index!=null&&/[^ACGT]/.test(state.sequence[index]));changes.push({type:uncertain?'not-evaluable':'lost',before:hit});}
  }
  for(const hit of after.hits)if(!retained.has(hit.id)){const sources=mapping.slice(hit.start,hit.end);const uncertain=before.capped||sources.some(source=>source!=null&&/[^ACGT]/.test(state.reference[source-state.start]||'N'));changes.push({type:uncertain?'not-evaluable':'gained',after:hit});}
  return {changes,complete:!before.capped&&!after.capped,policy:'Same engine, collection, background and thresholds; source identities align retained sites. Unknown windows and capped output cannot establish absence.'};
}
export {enumerateOrfs,translateCodon} from './local-orfs.js';
const list=value=>Array.isArray(value)?value:String(value??'').split(',').filter(Boolean).map(Number);
export function transcriptModel(feature) {
  if(feature?.details?.transcriptModel?.schema==='biolens-transcript-model/1')return feature.details.transcriptModel;
  if(feature?.schema==='biolens-transcript-model/1')return feature;
  const raw={...feature,...feature?.details};
  const starts=list(raw.exonStarts),ends=list(raw.exonEnds);
  if(!starts.length || starts.length!==ends.length || !Number.isFinite(Number(raw.cdsStart)) || !Number.isFinite(Number(raw.cdsEnd))) return null;
  return {id:raw.name||feature.name,version:raw.version||raw.name||'not supplied',chrom:raw.chrom,genome:raw.genome||raw.assembly,strand:raw.strand||feature.strand,cdsStart:Number(raw.cdsStart),cdsEnd:Number(raw.cdsEnd),exons:starts.map((start,i)=>({start,end:ends[i]})),partial:raw.cdsStartStat && raw.cdsStartStat!=='cmpl' || raw.cdsEndStat && raw.cdsEndStat!=='cmpl',geneticCode:Number(raw.transl_table||1),format:'genePred',phasePolicy:'Complete genePred CDS begins at first coding base; partial CDS is unresolved',...verifiedProteinIdentity(feature)};
}
export function transcriptContext(state,transcript) {
  const result=deriveTranscriptContext(state,transcript);
  const identityCompatible=transcript&&(!transcript.chrom||transcript.chrom===state.chrom)&&(!transcript.genome||transcript.genome===state.genome);
  return {...result,...(identityCompatible&&transcript.verifiedAccession?{accession:transcript.accession,verifiedAccession:true,accessionProvenance:transcript.accessionProvenance}:{}),origin:{genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id||'initial',transcriptId:transcript?.id||null}};
}
function deriveTranscriptContext(state,transcript) {
  if(!transcript)return {status:'unresolved',reason:'Select an annotated transcript with CDS and exon coordinates.'};
  if(transcript.status==='unresolved')return {status:'unresolved',reason:(transcript.diagnostics||[]).join(' ')||'Transcript model is unresolved.',transcript};
  if(state.draftMappingUnknown)return {status:'unresolved',reason:'Recovered draft base mapping is unresolved; sequence summaries are available but definitive transcript consequences are withheld.',transcript};
  if(transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome)return {status:'unresolved',reason:'Selected transcript belongs to a different assembly or chromosome than this working construct.',transcript};
  if(transcript.cdsStart===transcript.cdsEnd)return {status:'noncoding',transcript};
  if(transcript.partial||!resolveGeneticCode({},transcript.geneticCode).supported||!['+','-'].includes(transcript.strand))return {status:'unresolved',reason:'Partial CDS, missing strand, or unsupported genetic code.',transcript};
  const intervals=(transcript.cdsSegments||transcript.exons.map(exon=>({start:Math.max(exon.start,transcript.cdsStart),end:Math.min(exon.end,transcript.cdsEnd)}))).filter(exon=>exon.end>exon.start).sort((a,b)=>a.start-b.start);
  if(!intervals.length || intervals.some((exon,i)=>!Number.isInteger(exon.start)||!Number.isInteger(exon.end)||i>0&&intervals[i-1].end>exon.start))return {status:'unresolved',reason:'Invalid or overlapping CDS segments.',transcript};
  const revision=sequenceRevision(state),mapping=[];let position=0;
  for(const segment of revision.segments) for(let i=0;i<segment.length;i++) mapping.push({working:position++,source:segment.referenceStart==null?null:segment.referenceStart+i,identity:`${segment.id}:${segment.offset+i}`});
  const coding=[];
  const referenceSegments=state.analysisReferenceSegments||[];
  const appendReference=(start,end)=>{
    for(let source=start;source<end;source++){
      const segment=referenceSegments.find(segment=>segment.genome===state.genome&&segment.chrom===state.chrom&&segment.start<=source&&segment.end>source);
      if(!segment||!segment.sequence[source-segment.start])return false;
      coding.push({working:null,source,identity:null,base:segment.sequence[source-segment.start],provenance:'reference-derived'});
    }
    return true;
  };
  let lastSource=null;for(const base of mapping){base.leftSource=lastSource;if(base.source!=null)lastSource=base.source;}
  let nextSource=null;for(let i=mapping.length-1;i>=0;i--){mapping[i].rightSource=nextSource;if(mapping[i].source!=null)nextSource=mapping[i].source;}
  for(const interval of intervals) {
    if(!appendReference(interval.start,Math.min(interval.end,state.start)))return {status:'unresolved',reason:'CDS requires reference flanks not present in this pinned sequence snapshot; no missing sequence has been fabricated.',transcript};
    for(let i=0;i<mapping.length;i++) {
      const base=mapping[i];
      // An insertion belongs to a CDS only when both surviving source neighbors are inside that same exon.
      let inside=base.source!=null&&base.source>=interval.start&&base.source<interval.end;
      if(base.source==null) {
        inside=base.leftSource!=null&&base.rightSource!=null&&base.leftSource>=interval.start&&base.rightSource<interval.end;
      }
      if(inside)coding.push({...base,base:state.sequence[i]});
    }
    if(!appendReference(Math.max(interval.start,state.start+state.reference.length),interval.end))return {status:'unresolved',reason:'CDS requires reference flanks not present in this pinned sequence snapshot; no missing sequence has been fabricated.',transcript};
  }
  if(transcript.strand==='-') {coding.reverse();for(const base of coding)base.base=IUPAC_COMPLEMENT[base.base];}
  const cds=coding.map(base=>base.base).join(''),residues=[];
  const codeTable=GENETIC_CODES.find(table=>table.id===Number(transcript.geneticCode));
  for(let i=0;i+3<=cds.length;i+=3){
    const codon=cds.slice(i,i+3),codonIndex=[...codon].reduce((index,base)=>index*4+'TCAG'.indexOf(base),0);
    const initiation=i===0&&transcript.translationRole!=='stop-codon'&&/^[ACGT]{3}$/.test(codon)&&codeTable?.starts[codonIndex]==='M';
    residues.push({index:i/3+1,codon,aminoAcid:initiation?'M':translateCodon(codon,transcript.geneticCode),initiation,bases:coding.slice(i,i+3)});
  }
  return {status:/[^ACGT]/.test(cds)||residues.some(residue=>residue.aminoAcid==='X')?'partial':'ready',transcript,cds,protein:residues.map(residue=>residue.aminoAcid).join(''),residues,incompleteCodon:cds.length%3,input:referenceSegments.length?'Composite working sequence plus pinned reference-derived CDS flanks; not a measured sample transcript.':'working sequence; immutable source positions retained; insertions have no source coordinate',referenceSegments:referenceSegments.map(({sequence,...metadata})=>metadata),revision:revision.id};
}
export function localConsequences(state,transcript) {
  const current=transcriptContext(state,transcript),baseline=transcriptContext({...state,sequence:state.reference,sequenceRevision:null},transcript);
  if(current.status!=='ready'||baseline.status!=='ready')return {status:'unresolved',reason:current.reason||baseline.reason||'Ambiguous CDS prevents definitive consequences.',current,baseline};
  const changes=[];const length=Math.max(current.residues.length,baseline.residues.length);
  for(let i=0;i<length;i++) {
    const before=baseline.residues[i],after=current.residues[i];
    if(before?.codon!==after?.codon)changes.push({residue:i+1,before:before?.codon||null,after:after?.codon||null,beforeAminoAcid:before?.aminoAcid||null,afterAminoAcid:after?.aminoAcid||null,type:before?.aminoAcid===after?.aminoAcid?'synonymous':after?.aminoAcid==='*'?'stop-gained':before?.aminoAcid==='*'?'stop-lost':'amino-acid-changing'});
  }
  let annotatedStop=null;
  if(transcript.format==='gtf'&&transcript.stopCodonSegments?.length) {
    const stopModel={...transcript,translationRole:'stop-codon',cdsSegments:transcript.stopCodonSegments,cdsStart:Math.min(...transcript.stopCodonSegments.map(segment=>segment.start)),cdsEnd:Math.max(...transcript.stopCodonSegments.map(segment=>segment.end))};
    const beforeStop=transcriptContext({...state,sequence:state.reference,sequenceRevision:null},stopModel),afterStop=transcriptContext(state,stopModel);
    annotatedStop={status:beforeStop.status==='ready'&&afterStop.status==='ready'?'ready':'unresolved',baseline:beforeStop,current:afterStop,interpretation:'Separately annotated GTF stop codon; downstream translation after stop loss is not inferred.'};
    if(annotatedStop.status==='ready'&&beforeStop.cds!==afterStop.cds)changes.push({residue:baseline.residues.length+1,before:beforeStop.cds,after:afterStop.cds,beforeAminoAcid:beforeStop.protein,afterAminoAcid:afterStop.protein,type:beforeStop.protein==='*'&&afterStop.protein!=='*'?'stop-lost':beforeStop.protein!=='*'&&afterStop.protein==='*'?'stop-gained':beforeStop.protein===afterStop.protein?'synonymous':'amino-acid-changing',source:'separately-annotated-GTF-stop'});
  }
  const spliceBoundaries=transcript.exonCompleteness==='coding-segments-only'?[]:transcript.exons.slice(0,-1).flatMap((exon,i)=>[exon.end,transcript.exons[i+1].start]);
  const revision=sequenceRevision(state);let offset=0;const changedSources=new Set();
  for(const segment of revision.segments){for(let i=0;i<segment.length;i++){const source=segment.referenceStart==null?null:segment.referenceStart+i;if(source!=null&&state.sequence[offset+i]!==state.reference[source-state.start])changedSources.add(source);}offset+=segment.length;}
  const mapped=new Set(revision.segments.flatMap(segment=>segment.referenceStart==null?[]:Array.from({length:segment.length},(_,i)=>segment.referenceStart+i)));
  const insertedNear=revision.segments.flatMap((segment,index)=>segment.referenceStart==null?[revision.segments[index-1]?.referenceStart==null?null:revision.segments[index-1].referenceStart+revision.segments[index-1].length,revision.segments[index+1]?.referenceStart].filter(source=>source!=null):[]);
  const spliceOverlap=spliceBoundaries.filter(boundary=>insertedNear.some(source=>Math.abs(source-boundary)<=2)||[-2,-1,0,1].some(delta=>{const source=boundary+delta;return source>=state.start&&source<state.start+state.reference.length&&(changedSources.has(source)||!mapped.has(source));}));
  return {status:'ready',changes,annotatedStop,frameChanged:(current.cds.length-baseline.cds.length)%3!==0,spliceOverlap,spliceAssessment:transcript.exonCompleteness==='coding-segments-only'?'unresolved: exon boundaries unavailable':'annotated-boundary-overlap-only',interpretation:'Annotation-based complete constructed draft, not phenotype or experimental validation. Splice overlap does not predict a spliced product.',current,baseline};
}
export function primerCandidates(sequence,target,{length=20,flank=100,cap=100}={}) {
  sequence=validateSequence(sequence);
  if(!Number.isInteger(flank)||flank<1||flank>1000||!Number.isInteger(cap)||cap<1||cap>1000)throw new Error('Primer preview requires flanks of at most 1,000 bases and cap at most 1,000.');
  if(!Number.isInteger(length)||length<15||length>35||!target||!Number.isInteger(target.start)||!Number.isInteger(target.end)||target.start<0||target.end<=target.start||target.end>sequence.length)return {status:'unresolved',reason:'Choose an exact nonempty working-sequence target and primer length 15–35.',candidates:[]};
  const candidates=[];let total=0;
  for(let left=Math.max(0,target.start-flank);left+length<=target.start;left++)for(let right=target.end;right+length<=Math.min(sequence.length,target.end+flank);right++){
    const forward=sequence.slice(left,left+length),reverse=reverseComplement(sequence.slice(right,right+length));if(/[^ACGT]/.test(forward+reverse))continue;total++;
    if(candidates.length<cap)candidates.push({id:`primer:${left}:${right}`,start:left,end:right+length,forward:{sequence:forward,start:left,end:left+length,strand:'+'},reverse:{sequence:reverse,start:right,end:right+length,strand:'-'},amplicon:{start:left,end:right+length}});
  }
  return {status:total?'ready':'insufficient-flanks',candidates,total,capped:total>cap,target,template:'genomic working sequence',assumptions:'Geometry-only preview. No thermodynamic, dimer, specificity, or experimental validation.'};
}
export function localDependencyKey(input) {
  // Exact scientific dependency string intentionally excludes view, annotations, and layout.
  return JSON.stringify({engine:LOCAL_ENGINE_VERSION,owner:input.owner,domain:input.domain,sequence:input.state.sequence,reference:input.state.reference,genome:input.state.genome,chrom:input.state.chrom,start:input.state.start,geneticCodeMetadata:{validated:input.state.sourceManifest?.validated===true,geneticCode:input.state.sourceManifest?.geneticCode,transl_table:input.state.sourceManifest?.transl_table},segments:input.state.sequenceRevision?.segments,draftMappingUnknown:!!input.state.draftMappingUnknown,halo:input.state.analysisHalo,referenceSegments:input.state.analysisReferenceSegments,range:input.range,transcript:input.transcript,transcripts:input.transcripts,settings:scientificSettings(input.settings)});
}
export function localExecutionKey(input){return JSON.stringify([localDependencyKey(input),input.settings?.layers||{}]);}
export function runAutomaticAnalysis(input,cache=new Map()){
  const historyKey=JSON.stringify(['layer-history',input.owner,input.domain,input.state.genome,input.state.chrom]),history=cache.get(historyKey)||{},plan=layerPlan(input,history),settings={...input.settings};
  for(const layer of LOCAL_LAYERS)if(layer!=='transcripts')settings[layer]=plan[layer].run;
  // An explicit run bypasses only this layer's numerical result cache.
  for(const [key] of cache){let parsed;try{parsed=JSON.parse(key);}catch{continue;}const kind=parsed?.[0],layer=kind==='transcript-primers'?'primers':kind;if(plan[layer]?.explicit)cache.delete(key);}
  const disabledSettings={...settings,motifs:false,orfs:false,guides:false,primers:false,suppressTranscriptLayer:true};
  const result=computeAutomaticAnalysis({...input,settings:disabledSettings},cache),source=result.source,errors={};
  for(const layer of LOCAL_LAYERS)if(plan[layer].run){
    try{
      const partial=computeAutomaticAnalysis({...input,settings:{...disabledSettings,...(layer==='transcripts'?{suppressTranscriptLayer:false}:{[layer]:true})}},cache,false);
      for(const field of layer==='transcripts'?['transcript','isoforms','consequences']:[layer])if(partial[field]!==undefined)result[field]=partial[field];
    }catch(error){errors[layer]=error?.message||'Local layer computation failed.';}
  }
  result.layerStates={};result.frozenLayers={};
  for(const layer of LOCAL_LAYERS){const item=plan[layer],field=layer==='transcripts'?'transcript':layer,value=layer==='transcripts'?{transcript:result.transcript,isoforms:result.isoforms,consequences:result.consequences}:result[field];
    const hasResult=layer==='transcripts'?!!(result.transcript||result.isoforms?.length):value!==undefined;
    let retained=history[layer];if(item.run&&hasResult)retained={result:value,source,dependencyKey:item.key,runNonce:item.runNonce};else if(retained)retained={...retained,runNonce:item.runNonce};else retained={runNonce:item.runNonce};history[layer]=retained;
    const outcome=layer==='transcripts'?result.transcript:value;
    const current=retained.dependencyKey===item.key,status=!item.enabled?'disabled':errors[layer]?'failed':item.run?(hasResult?(outcome?.status||'ready'):'unavailable'):current?'paused-current':'paused-stale';
    result.layerStates[layer]={status,paused:item.paused,reason:errors[layer]||(item.run&&outcome?.reason)||(!item.enabled?'Layer is disabled or has no selected annotated input.':item.run?(hasResult?'Computed for the current scientific dependencies.':'Required collection or input is unavailable.'):current?'Paused; retained snapshot matches input but is not an active overlay.':'Paused; current dependencies differ from the retained snapshot.'),dependencyKey:item.key,computedFor:retained.source||null,currentFor:source};
    if(item.enabled&&(!item.run||errors[layer])&&retained.result)result.frozenLayers[layer]={result:retained.result,source:retained.source,dependencyKey:retained.dependencyKey,status:!errors[layer]&&current?'paused-current':'stale'};
  }
  cache.delete(historyKey);cache.set(historyKey,history);while(cache.size>12)cache.delete(cache.keys().next().value);
  return result;
}
/** Reuse numerical results only for identical scientific dependencies. Revision
 * provenance is rebound explicitly after durable acknowledgment; source identity
 * and every base-mapping segment remain part of the checked scientific key. */
export function bindLocalResult(completed,input,key=localDependencyKey(input)) {
  if(!completed?.result||completed.key!==key)return null;
  const result=completed.result,revision=input.state.sequenceRevision?.id||'initial';
  if(result.source.revision===revision)return result;
  const bindTranscript=value=>value?{...value,...(value.revision!==undefined?{revision:sequenceRevision(input.state).id}:{}),...(value.origin?{origin:{...value.origin,revision}}:{})}:value;
  const bindConsequences=value=>value?{...value,current:bindTranscript(value.current),...(value.annotatedStop?{annotatedStop:{...value.annotatedStop,current:bindTranscript(value.annotatedStop.current)}}:{})}:value;
  const primers=result.primers?.templateContext?{...result.primers,templateContext:{...result.primers.templateContext,source:{...result.primers.templateContext.source,revision}}}:result.primers;
  const layerStates=result.layerStates?Object.fromEntries(Object.entries(result.layerStates).map(([layer,status])=>[layer,{...status,currentFor:{...status.currentFor,revision},computedFor:status.status==='ready'&&status.computedFor?{...status.computedFor,revision}:status.computedFor}])):undefined;
  return {...result,source:{...result.source,revision},...(layerStates?{layerStates}:{}),primers,transcript:bindTranscript(result.transcript),consequences:bindConsequences(result.consequences),...(result.isoforms?{isoforms:result.isoforms.map(isoform=>({...isoform,context:bindTranscript(isoform.context),consequences:bindConsequences(isoform.consequences)}))}:{})};
}
function computeAutomaticAnalysis(input,cache=new Map(),includeSummary=true) {
  const {state,range,transcript,settings={}}=input,sequence=state.sequence;
  const validRange=range&&range.start>=0&&range.end<=sequence.length&&range.end>range.start;
  const result={engine:LOCAL_ENGINE_VERSION,owner:input.owner,source:{genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id||'initial',sequence,domain:input.domain||'project',coverage:input.coverage},...(includeSummary?{summary:sequenceSummary(sequence),selection:validRange?{...sequenceSummary(sequence.slice(range.start,range.end)),range}:null}:{})};
  const reuse=(kind,parameters,compute)=>{const key=JSON.stringify([kind,sequence,parameters]);if(cache.has(key))return cache.get(key);const value=compute();cache.set(key,value);while(cache.size>12)cache.delete(cache.keys().next().value);return value;};
  const collection=settings.resolvedCollection?.id===settings.collection?settings.resolvedCollection:settings.importedCollection?.id===settings.collection?settings.importedCollection:MOTIF_COLLECTIONS.find(collection=>collection.id===settings.collection);
  if(settings.motifs&&collection){
    const parameters=motifParameters(settings,collection);
    const scannerKey=JSON.stringify(['incremental-scanner',input.owner,input.domain,state.genome,state.chrom]);let scanner=cache.get(scannerKey);if(!scanner)scanner=createMotifScanner();cache.delete(scannerKey);cache.set(scannerKey,scanner);
    const halo=state.analysisHalo;
    const scan=reuse('motifs',[collection,settings.background,settings.profileThreshold,halo],()=>{
      if(!halo)return scanner.scan(sequence,parameters);
      const expanded=scanner.scan(halo.left+sequence+halo.right,parameters);
      const hits=expanded.hits.map(hit=>({...hit,start:hit.start-halo.left.length,end:hit.end-halo.left.length})).filter(hit=>hit.start<sequence.length&&hit.end>0);
      return {...expanded,hits,total:expanded.capped?null:hits.length,scope:'Loaded reference tile with up to 99-base boundary halo; only overlapping hits listed',coverage:{...expanded.coverage,haloBases:halo.left.length+halo.right.length,haloPartial:halo.partial}};
    });
    const baselineKey=JSON.stringify(['baseline-motifs',state.reference,parameters]);let baseline=cache.get(baselineKey);if(!baseline){baseline=scanMotifs(state.reference,parameters);cache.set(baselineKey,baseline);while(cache.size>12)cache.delete(cache.keys().next().value);}
    result.motifs={...scan,collection,thresholdPolicy:parameters.thresholdPolicy,comparison:input.domain==='reference'?{changes:scan.hits.map(hit=>({type:'retained',after:hit})),complete:!scan.capped}:compareMotifScans(baseline,scan,state)};
  }
  if(settings.orfs){const codeSelection=resolveGeneticCode(state.sourceManifest||{},settings.orfConfig?.geneticCode??1);result.orfs=reuse('orfs',[settings.orfMinLength,settings.orfConfig,codeSelection],()=>({...enumerateOrfs(sequence,{...settings.orfConfig,geneticCode:codeSelection.geneticCode,minLength:Number(settings.orfMinLength)||30}),codeSelection}));}
  if(settings.guides)result.guides=reuse('guides',[settings.guideConfig,validRange?range:null],()=>guideCandidates(sequence,{...settings.guideConfig,target:validRange?range:null}));
  if(settings.primers)result.primers=settings.primerTemplate==='transcript'?reuse('transcript-primers',[range,settings.primerLength,transcript,state.reference,state.sequenceRevision?.segments,state.analysisReferenceSegments,state.draftMappingUnknown],()=>transcriptPrimerCandidates(state,transcript,validRange?range:null,{length:Number(settings.primerLength)||20})):reuse('primers',[range,settings.primerLength],()=>primerCandidates(sequence,validRange?range:null,{length:Number(settings.primerLength)||20}));
  if(result.primers?.templateContext&&result.primers.templateContext.source.revision!==result.source.revision)result.primers={...result.primers,templateContext:{...result.primers.templateContext,source:{...result.primers.templateContext.source,revision:result.source.revision}}};
  const isoforms=[...new Map([...(input.transcripts||[]),...(transcript?[transcript]:[])].map(model=>[transcriptSelectionKey(model),model])).values()];
  if(isoforms.length&&!settings.suppressTranscriptLayer)result.isoforms=reuse('transcripts',[isoforms,state.reference,state.sequenceRevision,state.draftMappingUnknown,state.analysisReferenceSegments],()=>isoforms.map(model=>({transcript:model,context:transcriptContext(state,model),consequences:localConsequences(state,model)})));
  if(transcript&&!settings.suppressTranscriptLayer){const preferred=result.isoforms.find(item=>item.transcript===transcript)||{context:transcriptContext(state,transcript),consequences:localConsequences(state,transcript)};result.transcript=preferred.context;result.consequences=preferred.consequences;}
  return result;
}
