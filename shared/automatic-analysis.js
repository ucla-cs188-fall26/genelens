import { IUPAC_COMPLEMENT, sequenceRevision, reviseSequence } from './coordinate-model.js';
import { verifiedProteinIdentity } from './protein-context.js';
import {createMotifScanner} from './motif-scanner.js';
import {JASPAR_LIBRARY} from './jaspar-library.js';
import {JASPAR_PRESET} from './jaspar-core-preset.js';
import {guideCandidatesWork} from './local-guides.js';
import {transcriptPrimerCandidatesWork} from './transcript-primers.js';
import {LOCAL_LAYERS,scientificSettings,layerPlan,declaredSourceVersion} from './local-layer-state.js';
import {enumerateOrfs,enumerateOrfsWork,translateCodon,resolveGeneticCode,GENETIC_CODES} from './local-orfs.js';
import {transcriptSelectionKey} from './transcript-selection.js';
import {transcriptContext,localConsequences,transcriptContextWork,localConsequencesWork} from './transcript-consequences.js';
import {scopedVariantConsequencesWork} from './variant-consequences.js';
import {readReferenceSequenceCoverage} from './reference-sequence-store.js';
export {guideCandidates} from './local-guides.js';

export function prepareAnalysisDraft(state,previous,edit,id='local-draft') {
  const base=previous?.sequence!=null?{...state,sequence:previous.sequence,sequenceRevision:previous.sequenceRevision}:state;
  return {sequence:base.sequence.slice(0,edit.start)+edit.sequence+base.sequence.slice(edit.end),sequenceRevision:reviseSequence(base,edit,id)};
}
export function automaticSource({state,reference,referenceLocation=state,browsingReference=false,draft,owner,range,actorId}) {
  if(browsingReference) {
    const unavailable=()=>({state:{...state,sequence:'',reference:'',sequenceRevision:null},range:null,domain:'reference',status:'unavailable'});
    let authority=null;
    if(reference&&Object.hasOwn(reference,'referenceCoverage')){
      authority=readReferenceSequenceCoverage(reference.referenceCoverage,{genome:referenceLocation?.genome,chrom:referenceLocation?.chrom,actorId});
      if(!authority||authority.snapshot.status!=='ready'||authority.snapshot.source.assembly!==reference.genome||authority.snapshot.chrom!==reference.chrom||authority.snapshot.start!==reference.start||authority.snapshot.end!==reference.end||authority.snapshot.sequence!==reference.sequence)return unavailable();
    }
    if(!reference||typeof reference.sequence!=='string'||reference.sequence.length!==reference.end-reference.start||!reference.genome||!reference.chrom)return {state:{...state,sequence:'',reference:'',sequenceRevision:null},range:null,domain:'reference',status:'unavailable'};
    const source={genome:reference.genome,chrom:reference.chrom,start:reference.start,end:reference.end,sequence:reference.sequence,reference:reference.sequence,sequenceRevision:null,sourceVersion:authority?authority.snapshot.sourceVersion??null:declaredSourceVersion(reference),sourceManifest:{source:reference.source,fetchedAt:reference.fetchedAt,validated:reference.sourceManifest?.validated===true,geneticCode:reference.sourceManifest?.geneticCode,transl_table:reference.sourceManifest?.transl_table}};
    const selected=range?.domain==='reference'&&range.assembly===reference.genome&&range.contig===reference.chrom?{start:range.start-reference.start,end:range.end-reference.start}:null;
    return {state:source,range:selected,domain:'reference',status:'ready',...(authority?{isCurrent:authority.isCurrent,acquireReference:authority.acquire,referenceAuthority:{actorId,source:authority.snapshot.source,isCurrent:authority.isCurrent}}:{}),coverage:{start:reference.start,end:reference.end,scope:'loaded reference tile, not the entire chromosome',boundaryPolicy:'Complete windows inside loaded tile only; sites crossing an unloaded edge are not evaluated.'}};
  }
  const matches=draft&&draft.owner===owner&&draft.genome===state.genome&&draft.chrom===state.chrom&&draft.start===state.start&&draft.sequence!==state.sequence;
  return {state:matches?{...state,sequence:draft.sequence,sequenceRevision:draft.sequenceRevision,draftMappingUnknown:!draft.sequenceRevision}:state,range,domain:'project',status:matches?'draft':'ready'};
}

export const LOCAL_ENGINE_VERSION = 'biolens-local-3';
const bases = 'ACGT';
const symbols = { A:'A', C:'C', G:'G', T:'T', R:'AG', Y:'CT', S:'CG', W:'AT', K:'GT', M:'AC', B:'CGT', D:'AGT', H:'ACT', V:'ACG', N:'ACGT' };
export const reverseComplement = sequence => [...sequence].reverse().map(base => IUPAC_COMPLEMENT[base] || 'N').join('');
export function importProfileCollection(input) {
  const text=value=>typeof value==='string'&&value.trim().length>0;
  const scalar=value=>text(value)||typeof value==='number'&&Number.isFinite(value);
  const optionalText=(value,field)=>{if(value!==undefined&&!text(value))throw new Error(`${field} must be a nonempty string when supplied.`);};
  if(!input||Array.isArray(input)||!text(input.id)||!scalar(input.version)||!scalar(input.taxon)||!Array.isArray(input.motifs)||!input.motifs.length||input.motifs.length>100)throw new Error('A profile collection requires a nonempty id, scalar version and taxon, and 1–100 motifs. Versions and taxon labels accept nonempty strings or finite numbers.');
  optionalText(input.label,'Collection label');optionalText(input.source,'Collection source');
  const motifs=input.motifs.map(motif=>{
    if(!motif||Array.isArray(motif)||typeof motif.id!=='string'||!/^[A-Za-z0-9_.:-]+$/.test(motif.id)||!scalar(motif.version))throw new Error('Each profile requires a string identifier and scalar version (nonempty string or finite number).');
    optionalText(motif.name,'Profile name');optionalText(motif.label,'Profile label');optionalText(motif.source,'Profile source');optionalText(motif.sourceUrl,'Profile source URL');
    let profile=motif.profile;
    if(motif.pfm){
      const lengths=bases.split('').map(base=>Array.isArray(motif.pfm[base])?motif.pfm[base].length:null);
      if(!lengths.every(length=>length===lengths[0]&&length>0&&length<=100))throw new Error('PFM must supply equally sized A/C/G/T arrays.');
      profile=Array.from({length:lengths[0]},(_,i)=>{
        const counts=bases.split('').map(base=>{
          const value=motif.pfm[base][i];
          if(typeof value!=='number'&&!(typeof value==='string'&&value.trim().length))throw new Error('Invalid PFM counts: supply explicit finite nonnegative numbers or numeric strings.');
          const count=Number(value);if(!Number.isFinite(count)||count<0)throw new Error('Invalid PFM counts: supply explicit finite nonnegative numbers or numeric strings.');return count;
        });
        const denominator=counts.reduce((a,b)=>a+b,0)+1;
        if(!Number.isFinite(denominator))throw new Error('Invalid PFM counts: column total exceeds finite numeric range.');
        return Object.fromEntries(bases.split('').map((base,j)=>[base,(counts[j]+.25)/denominator]));
      });
    }
    scanMotifs('',{motifs:[{...motif,profile}]});
    return {...motif,version:String(motif.version),profile,type:'profile-log-odds',threshold:Number.isFinite(motif.threshold)?motif.threshold:0};
  });
  if(new Set(motifs.map(motif=>motif.id)).size!==motifs.length)throw new Error('Profile identifiers must be distinct within the imported collection.');
  return {id:input.id,version:String(input.version),taxon:String(input.taxon),label:input.label||input.id,source:input.source||'User supplied profile collection',meaning:'Predicted profile matches, not measured binding. Imported count matrices use total pseudocount 1, uniform prior.',motifs};
}
const importedProfileValidation=new Map();let importedProfileValidationBytes=0;
const freezeProfileValue=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const child of Object.values(value))freezeProfileValue(child);Object.freeze(value);}return value;};
/** Worker requests clone objects, so cache by complete content rather than ID,
 * version or object identity. Bounded cache avoids renormalizing every edit. */
export function validatedImportedProfileCollection(input){
  const key=JSON.stringify(input);if(importedProfileValidation.has(key)){const value=importedProfileValidation.get(key);importedProfileValidation.delete(key);importedProfileValidation.set(key,value);return value;}
  const value=freezeProfileValue(importProfileCollection(structuredClone(input)));
  if(key.length<=1_000_000){importedProfileValidation.set(key,value);importedProfileValidationBytes+=key.length;while(importedProfileValidation.size>4||importedProfileValidationBytes>2_000_000){const oldest=importedProfileValidation.keys().next().value;importedProfileValidationBytes-=oldest.length;importedProfileValidation.delete(oldest);}}
  return value;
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
  return drainLocalWork(sequenceSummaryWork(sequence));
}
function drainLocalWork(work){let step;do{step=work.next();}while(!step.done);return step.value;}
function postprocessWorkControl({workQuantum=2048,isCurrent=()=>true}={}){
  if(!Number.isSafeInteger(workQuantum)||workQuantum<1)throw Error('Work quantum must be a positive safe integer.');
  const check=()=>{if(isCurrent()!==true)throw new DOMException('Analysis retired','AbortError');};
  let units=0,phase;
  return {check,tick(nextPhase){phase=nextPhase;if(++units<workQuantum)return null;check();const receipt={phase,units};units=0;return receipt;},finish(){check();return units?{phase,units}:null;}};
}
export function* sequenceSummaryWork(sequence,options={}) {
  const work=postprocessWorkControl(options);work.check();
  sequence = validateSequence(sequence);
  const counts = Object.fromEntries(Object.keys(symbols).map(base => [base,0]));
  for (const base of sequence){counts[base]++;const receipt=work.tick('summary');if(receipt){yield receipt;work.check();}}
  const receipt=work.finish();if(receipt){yield receipt;work.check();}
  const evaluated = bases.split('').reduce((sum,base) => sum + counts[base],0);
  return { length:sequence.length, counts, evaluated, unknown:sequence.length-evaluated, gc:evaluated ? (counts.G+counts.C)/evaluated : null, denominator:'unambiguous A/C/G/T positions' };
}
export function scanMotifs(sequence,options={}) { return createMotifScanner().scan(sequence,options); }
export function compareMotifScans(before,after,state) {
  return drainLocalWork(compareMotifScansWork(before,after,state));
}
export function* compareMotifScansWork(before,after,state,options={}) {
  const work=postprocessWorkControl(options);work.check();
  const policy='Same engine, collection, background and thresholds; source identities align retained sites. Unknown windows and capped output cannot establish absence.';
  // There are no reported sites to align. Completeness still reflects output
  // caps, so this shortcut makes no stronger absence/significance claim.
  if(!before.hits.length&&!after.hits.length)return {changes:[],complete:!before.capped&&!after.capped,policy};
  const mapping=[],sourceIndices=new Map();
  for(const segment of sequenceRevision(state).segments)for(let i=0;i<segment.length;i++){
    const source=segment.referenceStart==null?null:segment.referenceStart+i,index=mapping.length;mapping.push(source);if(source!=null)sourceIndices.set(source,index);
    const receipt=work.tick('comparison-map');if(receipt){yield receipt;work.check();}
  }
  const currentKeys=new Map();for(const hit of after.hits){
    let receipt=work.tick('comparison-current');if(receipt){yield receipt;work.check();}
    const sources=mapping.slice(hit.start,hit.end);let aligned=true;
    for(const source of sources){if(source==null)aligned=false;receipt=work.tick('comparison-current');if(receipt){yield receipt;work.check();}}
    const key=aligned?`${hit.name}:${hit.strand}:${sources.join(',')}`:null;if(key)currentKeys.set(key,hit);
  }
  const retained=new Set(),changes=[];
  for(const hit of before.hits){
    let receipt=work.tick('comparison-before');if(receipt){yield receipt;work.check();}
    const sources=Array.from({length:hit.end-hit.start},(_,i)=>state.start+hit.start+i);
    for(const source of sources){receipt=work.tick('comparison-before');if(receipt){yield receipt;work.check();}}
    const key=`${hit.name}:${hit.strand}:${sources.join(',')}`,match=currentKeys.get(key);
    if(match){retained.add(match.id);changes.push({type:match.score===hit.score?'retained':'changed-score',before:hit,after:match});}
    else {let uncertain=!!after.capped;for(const source of sources){const index=sourceIndices.get(source);if(!uncertain&&index!=null&&/[^ACGT]/.test(state.sequence[index]))uncertain=true;receipt=work.tick('comparison-before');if(receipt){yield receipt;work.check();}}changes.push({type:uncertain?'not-evaluable':'lost',before:hit});}
  }
  for(const hit of after.hits){let receipt=work.tick('comparison-after');if(receipt){yield receipt;work.check();}if(!retained.has(hit.id)){const sources=mapping.slice(hit.start,hit.end);let uncertain=!!before.capped;for(const source of sources){if(!uncertain&&source!=null&&/[^ACGT]/.test(state.reference[source-state.start]||'N'))uncertain=true;receipt=work.tick('comparison-after');if(receipt){yield receipt;work.check();}}changes.push({type:uncertain?'not-evaluable':'gained',after:hit});}}
  const receipt=work.finish();if(receipt){yield receipt;work.check();}
  return {changes,complete:!before.capped&&!after.capped,policy:'Same engine, collection, background and thresholds; source identities align retained sites. Unknown windows and capped output cannot establish absence.'};
}
export {enumerateOrfs,translateCodon} from './local-orfs.js';
const list=value=>Array.isArray(value)?value:String(value??'').split(',').filter(Boolean).map(Number);
export function transcriptModel(feature) {
  if(feature?.structuralAnnotation?.format==='bigGenePred')return feature.structuralAnnotation.model;
  if(feature?.details?.transcriptModel?.schema==='biolens-transcript-model/1')return feature.details.transcriptModel;
  if(feature?.schema==='biolens-transcript-model/1')return feature;
  // Ordinary imported JSON without exon starts cannot be genePred. Avoid
  // copying every unrelated signal/motif record merely to reject it below.
  if(!Object.hasOwn(feature||{},'exonStarts')&&!Object.hasOwn(feature?.details||{},'exonStarts'))return null;
  const raw={...feature,...feature?.details};
  const starts=list(raw.exonStarts),ends=list(raw.exonEnds);
  if(!starts.length || starts.length!==ends.length || !Number.isFinite(Number(raw.cdsStart)) || !Number.isFinite(Number(raw.cdsEnd))) return null;
  return {id:raw.name||feature.name,version:raw.version||raw.name||'not supplied',chrom:raw.chrom,genome:raw.genome||raw.assembly,strand:raw.strand||feature.strand,cdsStart:Number(raw.cdsStart),cdsEnd:Number(raw.cdsEnd),exons:starts.map((start,i)=>({start,end:ends[i]})),partial:raw.cdsStartStat && raw.cdsStartStat!=='cmpl' || raw.cdsEndStat && raw.cdsEndStat!=='cmpl',geneticCode:Number(raw.transl_table||1),format:'genePred',phasePolicy:'Complete genePred CDS begins at first coding base; partial CDS is unresolved',...verifiedProteinIdentity(feature)};
}
export {transcriptContext,localConsequences} from './transcript-consequences.js';
export function primerCandidates(sequence,target,{length=20,flank=100,cap=100}={}) {
  return drainLocalWork(primerCandidatesWork(sequence,target,{length,flank,cap}));
}
export function* primerCandidatesWork(sequence,target,{length=20,flank=100,cap=100}={},options={}) {
  const work=postprocessWorkControl(options);work.check();
  sequence=validateSequence(sequence);
  if(!Number.isInteger(flank)||flank<1||flank>1000||!Number.isInteger(cap)||cap<1||cap>1000)throw new Error('Primer preview requires flanks of at most 1,000 bases and cap at most 1,000.');
  work.check();
  const unresolved=!Number.isInteger(length)||length<15||length>35||!target||!Number.isInteger(target.start)||!Number.isInteger(target.end)||target.start<0||target.end<=target.start||target.end>sequence.length;
  work.check();
  if(unresolved)return {status:'unresolved',reason:'Choose an exact nonempty working-sequence target and primer length 15–35.',candidates:[]};
  const candidates=[];let total=0;
  for(let left=Math.max(0,target.start-flank);left+length<=target.start;left++)for(let right=target.end;right+length<=Math.min(sequence.length,target.end+flank);right++){
    const forward=sequence.slice(left,left+length),reverse=reverseComplement(sequence.slice(right,right+length));
    if(!/[^ACGT]/.test(forward+reverse)){
      total++;
      if(candidates.length<cap)candidates.push({id:`primer:${left}:${right}`,start:left,end:right+length,forward:{sequence:forward,start:left,end:left+length,strand:'+'},reverse:{sequence:reverse,start:right,end:right+length,strand:'-'},amplicon:{start:left,end:right+length}});
    }
    const receipt=work.tick('genomic-primer-pair');if(receipt){yield receipt;work.check();}
  }
  const receipt=work.finish();if(receipt){yield receipt;work.check();}
  return {status:total?'ready':'insufficient-flanks',candidates,total,capped:total>cap,target,template:'genomic working sequence',assumptions:'Geometry-only preview. No thermodynamic, dimer, specificity, or experimental validation.'};
}
export function localDependencyObject(input) {
  // Exact scientific dependency string intentionally excludes view, annotations, and layout.
  return {engine:LOCAL_ENGINE_VERSION,owner:input.owner,domain:input.domain,sequence:input.state.sequence,reference:input.state.reference,genome:input.state.genome,chrom:input.state.chrom,start:input.state.start,sourceVersion:declaredSourceVersion(input.state),geneticCodeMetadata:{validated:input.state.sourceManifest?.validated===true,geneticCode:input.state.sourceManifest?.geneticCode,transl_table:input.state.sourceManifest?.transl_table},segments:input.state.sequenceRevision?.segments,draftMappingUnknown:!!input.state.draftMappingUnknown,halo:input.state.analysisHalo,referenceSegments:input.state.analysisReferenceSegments,range:input.range,transcript:input.transcript,transcripts:input.transcripts,variants:input.variants,variantSample:input.variantSample,variantRequest:input.variantRequest,settings:scientificSettings(input.settings)};
}
export function localDependencyKey(input){return JSON.stringify(localDependencyObject(input));}
export function localExecutionKey(input){return JSON.stringify([localDependencyKey(input),input.settings?.layers||{}]);}
export function runAutomaticAnalysis(input,cache=new Map()){
  const work=runAutomaticAnalysisWork(input,cache);let step;do{step=work.next();}while(!step.done);return step.value;
}
const analysisGenerations=new WeakMap();
export function runAutomaticAnalysisWork(input,target=new Map(),{workQuantum=2048,isCurrent=()=>true}={}){
  const generation=(analysisGenerations.get(target)||0)+1;analysisGenerations.set(target,generation);
  const current=()=>{if(analysisGenerations.get(target)!==generation||isCurrent()!==true||analysisGenerations.get(target)!==generation)throw new DOMException('Analysis retired','AbortError');return true;};
  return (function*(){
  current();
  const cache=new Map([...target].map(([key,value])=>[key,value?.fork instanceof Function?value.fork():value]));
  const options={workQuantum,isCurrent:current};
  const historyKey=JSON.stringify(['layer-history',input.owner,input.domain,input.state.genome,input.state.chrom]),history={...cache.get(historyKey)},plan=layerPlan(input,history),settings={...input.settings};
  for(const layer of LOCAL_LAYERS)if(layer!=='transcripts')settings[layer]=plan[layer].run;
  // An explicit run bypasses only this layer's numerical result cache.
  for(const [key] of cache){let parsed;try{parsed=JSON.parse(key);}catch{continue;}const kind=parsed?.[0],layer=kind==='transcript-primers'?'primers':kind==='variant-consequences'?'transcripts':kind;if(plan[layer]?.explicit)cache.delete(key);}
  const disabledSettings={...settings,motifs:false,orfs:false,guides:false,primers:false,suppressTranscriptLayer:true};
  const result=yield* computeAutomaticAnalysis({...input,settings:disabledSettings},cache,true,options),source=result.source,errors={};
  for(const layer of LOCAL_LAYERS)if(plan[layer].run){
    try{
      const partial=yield* computeAutomaticAnalysis({...input,settings:{...disabledSettings,...(layer==='transcripts'?{suppressTranscriptLayer:false}:{[layer]:true})}},cache,false,options);
      for(const field of layer==='transcripts'?['transcript','isoforms','consequences','variantConsequences']:[layer])if(partial[field]!==undefined)result[field]=partial[field];
    }catch(error){current();if(error?.name==='AbortError')throw error;errors[layer]=error?.message||'Local layer computation failed.';}
  }
  result.layerStates={};result.frozenLayers={};
  for(const layer of LOCAL_LAYERS){const item=plan[layer],field=layer==='transcripts'?'transcript':layer,value=layer==='transcripts'?{transcript:result.transcript,isoforms:result.isoforms,consequences:result.consequences,variantConsequences:result.variantConsequences}:result[field];
    const hasResult=layer==='transcripts'?!!(result.transcript||result.isoforms?.length||result.variantConsequences):value!==undefined;
    let retained=history[layer];if(item.run&&hasResult)retained={result:value,source,dependencyKey:item.key,runNonce:item.runNonce};else if(retained)retained={...retained,runNonce:item.runNonce};else retained={runNonce:item.runNonce};history[layer]=retained;
    const outcome=layer==='transcripts'?result.transcript:value;
    const current=retained.dependencyKey===item.key,status=!item.enabled?'disabled':errors[layer]?'failed':item.run?(hasResult?(outcome?.status||'ready'):'unavailable'):current?'paused-current':'paused-stale';
    result.layerStates[layer]={status,paused:item.paused,reason:errors[layer]||(item.run&&outcome?.reason)||(!item.enabled?'Layer is disabled or has no selected annotated input.':item.run?(hasResult?'Computed for the current scientific dependencies.':'Required collection or input is unavailable.'):current?'Paused; retained snapshot matches input but is not an active overlay.':'Paused; current dependencies differ from the retained snapshot.'),dependencyKey:item.key,computedFor:retained.source||null,currentFor:source};
    if(item.enabled&&(!item.run||errors[layer])&&retained.result)result.frozenLayers[layer]={result:retained.result,source:retained.source,dependencyKey:retained.dependencyKey,status:!errors[layer]&&current?'paused-current':'stale'};
  }
  cache.delete(historyKey);cache.set(historyKey,history);while(cache.size>12)cache.delete(cache.keys().next().value);
  current();target.clear();for(const [key,value]of cache)target.set(key,value);
  return result;
  })();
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
function* computeAutomaticAnalysis(input,cache=new Map(),includeSummary=true,options={}) {
  const {state,range,transcript,settings={}}=input,sequence=state.sequence;
  const validRange=range&&range.start>=0&&range.end<=sequence.length&&range.end>range.start;
  const result={engine:LOCAL_ENGINE_VERSION,owner:input.owner,source:{genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id||'initial',sourceVersion:declaredSourceVersion(state),sequence,domain:input.domain||'project',coverage:input.coverage},...(includeSummary?{summary:yield* sequenceSummaryWork(sequence,options),selection:validRange?{...yield* sequenceSummaryWork(sequence.slice(range.start,range.end),options),range}:null}:{})};
  const reuse=(kind,parameters,compute)=>{const key=JSON.stringify([kind,sequence,parameters]);if(cache.has(key))return cache.get(key);const value=compute();cache.set(key,value);while(cache.size>12)cache.delete(cache.keys().next().value);return value;};
  function* reuseWork(kind,parameters,compute){const key=JSON.stringify([kind,sequence,parameters]);if(cache.has(key))return cache.get(key);const value=yield* compute();cache.set(key,value);while(cache.size>12)cache.delete(cache.keys().next().value);return value;}
  if(settings.motifs&&settings.motifBankQuarantined)throw new Error('Saved motif collection is quarantined; choose a validated collection explicitly.');
  const collection=!settings.motifs?null:settings.resolvedCollection&&settings.resolvedCollection.id===settings.collection?settings.resolvedCollection:settings.importedCollection&&settings.importedCollection.id===settings.collection?validatedImportedProfileCollection(settings.importedCollection):MOTIF_COLLECTIONS.find(collection=>collection.id===settings.collection);
  if(settings.motifs&&collection){
    const parameters=motifParameters(settings,collection);
    const scannerKey=JSON.stringify(['incremental-scanner',input.owner,input.domain,state.genome,state.chrom]);let scanner=cache.get(scannerKey);if(!scanner)scanner=createMotifScanner();cache.delete(scannerKey);cache.set(scannerKey,scanner);
    const halo=state.analysisHalo;
    const scanKey=JSON.stringify(['motifs',sequence,[collection,settings.background,settings.profileThreshold,halo]]);
    let scan=cache.get(scanKey);
    if(!cache.has(scanKey)){
      const expanded=yield* scanner.scanWork(halo?halo.left+sequence+halo.right:sequence,parameters,options);
      if(!halo)scan=expanded;else{
      const hits=expanded.hits.map(hit=>({...hit,start:hit.start-halo.left.length,end:hit.end-halo.left.length})).filter(hit=>hit.start<sequence.length&&hit.end>0);
      scan={...expanded,hits,total:expanded.capped?null:hits.length,scope:'Loaded reference tile with up to 99-base boundary halo; only overlapping hits listed',coverage:{...expanded.coverage,haloBases:halo.left.length+halo.right.length,haloPartial:halo.partial}};
      }
      cache.set(scanKey,scan);while(cache.size>12)cache.delete(cache.keys().next().value);
    }
    let baseline;
    if(input.domain!=='reference'){
      const baselineKey=JSON.stringify(['baseline-motifs',state.reference,parameters]);baseline=cache.get(baselineKey);
      if(!baseline)baseline=yield* createMotifScanner().scanWork(state.reference,parameters,options);
      // The immutable baseline is read on every project edit. Renew its recency
      // like the scanner/history. Reference browsing never consumes a baseline:
      // its comparison below labels observed sites retained without that scan.
      cache.delete(baselineKey);cache.set(baselineKey,baseline);
      while(cache.size>12)cache.delete(cache.keys().next().value);
    }
    let comparison;
    if(input.domain==='reference'){
      const changes=[],work=postprocessWorkControl(options);work.check();
      for(const hit of scan.hits){changes.push({type:'retained',after:hit});const receipt=work.tick('comparison-reference');if(receipt){yield receipt;work.check();}}
      const receipt=work.finish();if(receipt){yield receipt;work.check();}comparison={changes,complete:!scan.capped};
    }else comparison=yield* compareMotifScansWork(baseline,scan,state,options);
    result.motifs={...scan,collection,thresholdPolicy:parameters.thresholdPolicy,comparison};
  }
  if(settings.orfs){
    const codeSelection=resolveGeneticCode(state.sourceManifest||{},settings.orfConfig?.geneticCode??1);
    result.orfs=yield* reuseWork('orfs',[settings.orfMinLength,settings.orfConfig,codeSelection],function*(){
      const found=yield* enumerateOrfsWork(sequence,{...settings.orfConfig,geneticCode:codeSelection.geneticCode,minLength:Number(settings.orfMinLength)||30},options);
      return {...found,codeSelection};
    });
  }
  if(settings.guides)result.guides=yield* reuseWork('guides',[settings.guideConfig,validRange?range:null],()=>guideCandidatesWork(sequence,{...settings.guideConfig,target:validRange?range:null},options));
  if(settings.primers)result.primers=settings.primerTemplate==='transcript'?yield* reuseWork('transcript-primers',[range,settings.primerLength,transcript,state.reference,state.sequenceRevision?.segments,state.analysisReferenceSegments,state.draftMappingUnknown],()=>transcriptPrimerCandidatesWork(state,transcript,validRange?range:null,{length:Number(settings.primerLength)||20},options)):yield* reuseWork('primers',[range,settings.primerLength],()=>primerCandidatesWork(sequence,validRange?range:null,{length:Number(settings.primerLength)||20},options));
  if(result.primers?.templateContext&&result.primers.templateContext.source.revision!==result.source.revision)result.primers={...result.primers,templateContext:{...result.primers.templateContext,source:{...result.primers.templateContext.source,revision:result.source.revision}}};
  const isoforms=[...new Map([...(input.transcripts||[]),...(transcript?[transcript]:[])].map(model=>[transcriptSelectionKey(model),model])).values()];
  if(!settings.suppressTranscriptLayer&&(input.variants?.length||input.variantRequest?.scope.totalEnabledRecords)){
    result.variantConsequences=yield* reuseWork('variant-consequences',[isoforms,state.reference,state.genome,state.chrom,state.start,state.analysisReferenceSegments,input.variants,input.variantSample,input.variantRequest],()=>scopedVariantConsequencesWork(state,isoforms,input.variants,input.variantSample,input.variantRequest,options));
  }
  if(isoforms.length&&!settings.suppressTranscriptLayer)result.isoforms=yield* reuseWork('transcripts',[isoforms,state.reference,state.sequenceRevision,state.draftMappingUnknown,state.analysisReferenceSegments],function*(){
    const items=[];
    for(const model of isoforms){
      const context=yield* transcriptContextWork(state,model,options);
      const consequences=yield* localConsequencesWork(state,model,options);
      items.push({transcript:model,context,consequences});
    }
    return items;
  });
  if(transcript&&!settings.suppressTranscriptLayer){
    let preferred=result.isoforms.find(item=>item.transcript===transcript);
    if(!preferred)preferred={context:yield* transcriptContextWork(state,transcript,options),consequences:yield* localConsequencesWork(state,transcript,options)};
    result.transcript=preferred.context;result.consequences=preferred.consequences;
  }
  return result;
}
