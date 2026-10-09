import { IUPAC_COMPLEMENT, sequenceRevision, reviseSequence } from './coordinate-model.js';
import { verifiedProteinIdentity } from './protein-context.js';

export function prepareAnalysisDraft(state,previous,edit,id='local-draft') {
  const base=previous?.sequence!=null?{...state,sequence:previous.sequence,sequenceRevision:previous.sequenceRevision}:state;
  return {sequence:base.sequence.slice(0,edit.start)+edit.sequence+base.sequence.slice(edit.end),sequenceRevision:reviseSequence(base,edit,id)};
}
export function automaticSource({state,reference,browsingReference=false,draft,owner,range}) {
  if(browsingReference) {
    if(!reference||typeof reference.sequence!=='string'||reference.sequence.length!==reference.end-reference.start||!reference.genome||!reference.chrom)return {state:{...state,sequence:'',reference:'',sequenceRevision:null},range:null,domain:'reference',status:'unavailable'};
    const source={genome:reference.genome,chrom:reference.chrom,start:reference.start,end:reference.end,sequence:reference.sequence,reference:reference.sequence,sequenceRevision:null,sourceManifest:{source:reference.source,fetchedAt:reference.fetchedAt}};
    const selected=range?.domain==='reference'&&range.assembly===reference.genome&&range.contig===reference.chrom?{start:range.start-reference.start,end:range.end-reference.start}:null;
    return {state:source,range:selected,domain:'reference',status:'ready',coverage:{start:reference.start,end:reference.end,scope:'loaded reference tile, not the entire chromosome',boundaryPolicy:'Complete windows inside loaded tile only; sites crossing an unloaded edge are not evaluated.'}};
  }
  const matches=draft&&draft.owner===owner&&draft.genome===state.genome&&draft.chrom===state.chrom&&draft.start===state.start&&draft.sequence!==state.sequence;
  return {state:matches?{...state,sequence:draft.sequence,sequenceRevision:draft.sequenceRevision,draftMappingUnknown:!draft.sequenceRevision}:state,range,domain:'project',status:matches?'draft':'ready'};
}

export const LOCAL_ENGINE_VERSION = 'biolens-local-1';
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
  { id:'human-core-v1', version:'1', label:'Human core sequence patterns v1', assemblies:['hg19','hg38'], meaning:'Exploratory consensus patterns, not a JASPAR collection or evidence of binding.', motifs:[{id:'TATA-consensus',pattern:'TATAWA'},{id:'E-box-consensus',pattern:'CANNTG'},{id:'CpG-dinucleotide',pattern:'CG'}] },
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
export function scanMotifs(sequence, { motifs=[], cap=1000, background={A:.25,C:.25,G:.25,T:.25}, threshold=0 }={}) {
  sequence = validateSequence(sequence);
  if (!Number.isInteger(cap) || cap < 1 || cap > 10000 || motifs.length > 100) throw new Error('Motif scan exceeds bounded limits.');
  if (!bases.split('').every(base => Number.isFinite(background[base]) && background[base]>0) || Math.abs(Object.values(background).reduce((a,b)=>a+b,0)-1)>1e-6) throw new Error('Background must contain positive normalized A/C/G/T probabilities.');
  const hits=[]; let total=0,evaluated=0,skipped=0,windows=0;
  for (const motif of motifs) {
    const pattern=motif.pattern?.toUpperCase(), profile=motif.profile;
    const width=profile?.length || pattern?.length;
    if (!width || width>100 || (!profile && /[^ACGTRYSWKMBDHVN]/.test(pattern))) throw new Error('Invalid bounded motif.');
    if (profile && profile.some(row=>!bases.split('').every(base=>Number.isFinite(row[base])&&row[base]>=0) || Math.abs(Object.values(row).reduce((a,b)=>a+b,0)-1)>1e-6)) throw new Error('Profile columns must be normalized probabilities.');
    for (let start=0;start+width<=sequence.length;start++) {
      const word=sequence.slice(start,start+width); windows++;
      if (/[^ACGT]/.test(word)) {skipped++;continue;} evaluated++;
      const matches=[];
      for (const strand of ['+','-']) {
        const oriented=strand==='+'?word:reverseComplement(word);
        const score=profile ? [...oriented].reduce((sum,base,i)=>sum+Math.log2(profile[i][base]/background[base]),0) : null;
        if (profile ? score >= (motif.threshold ?? threshold) : [...oriented].every((base,i)=>symbols[pattern[i]].includes(base))) matches.push({strand,score});
      }
      // One physical interval for a palindromic match, retaining both strand interpretations.
      if (matches.length) { total++; if(hits.length<cap)hits.push({id:`${motif.id}:${start}`,name:motif.id,start,end:start+width,strand:matches.length===2?'±':matches[0].strand,strands:matches.map(match=>match.strand),strandScores:matches,score:matches[0].score,type:profile?'profile-log-odds':'iupac-exact',profileVersion:motif.version||null}); }
    }
  }
  return { hits,total,capped:total>cap,coverage:{windows,evaluated,skipped,ambiguityPolicy:'skip any window containing non-ACGT input'},background,threshold,significance:'Not calculated; log-odds scores are not p-values or q-values.',scope:'entire supplied sequence',engine:LOCAL_ENGINE_VERSION };
}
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
const codeLetters='FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
const code={}; let codeIndex=0;
for (const a of 'TCAG') for(const b of 'TCAG') for(const c of 'TCAG') code[a+b+c]=codeLetters[codeIndex++];
export const translateCodon=codon=>code[codon]||'X';
export function enumerateOrfs(sequence,{minLength=30,cap=500,geneticCode=1,circular=false}={}) {
  sequence=validateSequence(sequence);
  if(!Number.isInteger(minLength)||minLength<3||minLength>100000||!Number.isInteger(cap)||cap<1||cap>1000)throw new Error('ORF limits require 3–100,000 bases and at most 1,000 returned candidates.');
  if(geneticCode!==1||circular) return {status:'unsupported',reason:'Only explicitly chosen Standard code (1), linear template, ATG initiation are supported.',candidates:[]};
  const candidates=[];let total=0;
  for(const strand of ['+','-']) {
    const text=strand==='+'?sequence:reverseComplement(sequence);
    for(let frame=0;frame<3;frame++) {
      let starts=[];
      for(let i=frame;i+3<=text.length;i+=3) {
        const codon=text.slice(i,i+3), uncertain=/[^ACGT]/.test(codon),stop=translateCodon(codon)==='*';
        if(codon==='ATG')starts.push(i);
        if(stop||uncertain||i+6>text.length) {
          const end=uncertain?i:i+3;
          for(const start of starts) if(end-start>=minLength) {total++;if(candidates.length<cap)candidates.push({id:`orf:${strand}:${start}`,start:strand==='+'?start:text.length-end,end:strand==='+'?end:text.length-start,strand,frame:frame+1,partial:!stop,uncertainEnd:uncertain,protein:Array.from({length:Math.floor((end-start)/3)},(_,j)=>translateCodon(text.slice(start+j*3,start+j*3+3))).join('')});}
          starts=[];
        }
      }
    }
  }
  return {status:'ready',candidates,total,capped:total>cap,geneticCode:1,startPolicy:'ATG only',partialPolicy:'Include ATG-started candidates truncated by sequence end or ambiguity; no invented upstream starts',circular:false};
}
const list=value=>Array.isArray(value)?value:String(value??'').split(',').filter(Boolean).map(Number);
export function transcriptModel(feature) {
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
  if(!transcript)return {status:'unresolved',reason:'Select an annotated genePred transcript with CDS and exon coordinates.'};
  if(state.draftMappingUnknown)return {status:'unresolved',reason:'Recovered draft base mapping is unresolved; sequence summaries are available but definitive transcript consequences are withheld.',transcript};
  if(transcript.chrom&&transcript.chrom!==state.chrom||transcript.genome&&transcript.genome!==state.genome)return {status:'unresolved',reason:'Selected transcript belongs to a different assembly or chromosome than this working construct.',transcript};
  if(transcript.cdsStart===transcript.cdsEnd)return {status:'noncoding',transcript};
  if(transcript.partial||transcript.geneticCode!==1||!['+','-'].includes(transcript.strand))return {status:'unresolved',reason:'Partial CDS, missing strand, or unsupported genetic code.',transcript};
  const intervals=transcript.exons.map(exon=>({start:Math.max(exon.start,transcript.cdsStart),end:Math.min(exon.end,transcript.cdsEnd)})).filter(exon=>exon.end>exon.start).sort((a,b)=>a.start-b.start);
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
  for(let i=0;i+3<=cds.length;i+=3)residues.push({index:i/3+1,codon:cds.slice(i,i+3),aminoAcid:translateCodon(cds.slice(i,i+3)),bases:coding.slice(i,i+3)});
  return {status:/[^ACGT]/.test(cds)?'partial':'ready',transcript,cds,protein:residues.map(residue=>residue.aminoAcid).join(''),residues,incompleteCodon:cds.length%3,input:referenceSegments.length?'Composite working sequence plus pinned reference-derived CDS flanks; not a measured sample transcript.':'working sequence; immutable source positions retained; insertions have no source coordinate',referenceSegments:referenceSegments.map(({sequence,...metadata})=>metadata),revision:revision.id};
}
export function localConsequences(state,transcript) {
  const current=transcriptContext(state,transcript),baseline=transcriptContext({...state,sequence:state.reference,sequenceRevision:null},transcript);
  if(current.status!=='ready'||baseline.status!=='ready')return {status:'unresolved',reason:current.reason||baseline.reason||'Ambiguous CDS prevents definitive consequences.',current,baseline};
  const changes=[];const length=Math.max(current.residues.length,baseline.residues.length);
  for(let i=0;i<length;i++) {
    const before=baseline.residues[i],after=current.residues[i];
    if(before?.codon!==after?.codon)changes.push({residue:i+1,before:before?.codon||null,after:after?.codon||null,beforeAminoAcid:before?.aminoAcid||null,afterAminoAcid:after?.aminoAcid||null,type:before?.aminoAcid===after?.aminoAcid?'synonymous':after?.aminoAcid==='*'?'stop-gained':before?.aminoAcid==='*'?'stop-lost':'amino-acid-changing'});
  }
  const spliceBoundaries=transcript.exons.slice(0,-1).flatMap((exon,i)=>[exon.end,transcript.exons[i+1].start]);
  const revision=sequenceRevision(state);let offset=0;const changedSources=new Set();
  for(const segment of revision.segments){for(let i=0;i<segment.length;i++){const source=segment.referenceStart==null?null:segment.referenceStart+i;if(source!=null&&state.sequence[offset+i]!==state.reference[source-state.start])changedSources.add(source);}offset+=segment.length;}
  const mapped=new Set(revision.segments.flatMap(segment=>segment.referenceStart==null?[]:Array.from({length:segment.length},(_,i)=>segment.referenceStart+i)));
  const insertedNear=revision.segments.flatMap((segment,index)=>segment.referenceStart==null?[revision.segments[index-1]?.referenceStart==null?null:revision.segments[index-1].referenceStart+revision.segments[index-1].length,revision.segments[index+1]?.referenceStart].filter(source=>source!=null):[]);
  const spliceOverlap=spliceBoundaries.filter(boundary=>insertedNear.some(source=>Math.abs(source-boundary)<=2)||[-2,-1,0,1].some(delta=>{const source=boundary+delta;return source>=state.start&&source<state.start+state.reference.length&&(changedSources.has(source)||!mapped.has(source));}));
  return {status:'ready',changes,frameChanged:(current.cds.length-baseline.cds.length)%3!==0,spliceOverlap,interpretation:'Annotation-based complete constructed draft, not phenotype or experimental validation. Splice overlap does not predict a spliced product.',current,baseline};
}
export function guideCandidates(sequence,{cap=500,pam='NGG',length=20}={}) {
  sequence=validateSequence(sequence);
  if(pam!=='NGG'||length!==20)return {status:'unsupported',reason:'Only SpCas9 20-base guide / NGG PAM is supported.',candidates:[]};
  const candidates=[];let total=0;
  for(const strand of ['+','-']){const text=strand==='+'?sequence:reverseComplement(sequence);for(let i=0;i+23<=text.length;i++){
    const guide=text.slice(i,i+20),match=text.slice(i+20,i+23);if(/[^ACGT]/.test(guide)||! /^[ACGT]GG$/.test(match))continue;total++;
    const interval=(start,end)=>strand==='+'?{start,end}:{start:text.length-end,end:text.length-start};
    if(candidates.length<cap)candidates.push({id:`guide:${strand}:${i}`,sequence:guide,pam:match,strand,guide:interval(i,i+20),pamInterval:interval(i+20,i+23),...interval(i,i+23),gc:sequenceSummary(guide).gc});
  }}
  return {status:'ready',candidates,total,capped:total>cap,nuclease:'SpCas9 / NGG',scope:'supplied sequence only',specificity:'Genome-wide uniqueness unknown; no efficiency prediction or optimization performed.'};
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
  return JSON.stringify({engine:LOCAL_ENGINE_VERSION,owner:input.owner,domain:input.domain,sequence:input.state.sequence,reference:input.state.reference,genome:input.state.genome,chrom:input.state.chrom,start:input.state.start,segments:input.state.sequenceRevision?.segments,draftMappingUnknown:input.state.draftMappingUnknown,halo:input.state.analysisHalo,referenceSegments:input.state.analysisReferenceSegments,range:input.range,transcript:input.transcript,settings:input.settings});
}
export function runAutomaticAnalysis(input,cache=new Map()) {
  const {state,range,transcript,settings={}}=input,sequence=state.sequence;
  const validRange=range&&range.start>=0&&range.end<=sequence.length&&range.end>range.start;
  const result={engine:LOCAL_ENGINE_VERSION,owner:input.owner,source:{genome:state.genome,chrom:state.chrom,start:state.start,revision:state.sequenceRevision?.id||'initial',sequence,domain:input.domain||'project',coverage:input.coverage},summary:sequenceSummary(sequence),selection:validRange?{...sequenceSummary(sequence.slice(range.start,range.end)),range}:null};
  const reuse=(kind,parameters,compute)=>{const key=JSON.stringify([kind,sequence,parameters]);if(cache.has(key))return cache.get(key);const value=compute();cache.set(key,value);while(cache.size>12)cache.delete(cache.keys().next().value);return value;};
  const collection=settings.importedCollection?.id===settings.collection?settings.importedCollection:MOTIF_COLLECTIONS.find(collection=>collection.id===settings.collection);
  if(settings.motifs&&collection){
    const parameters=motifParameters(settings,collection);
    const halo=state.analysisHalo;
    const scan=reuse('motifs',[collection,settings.background,settings.profileThreshold,halo],()=>{
      if(!halo)return scanMotifs(sequence,parameters);
      const expanded=scanMotifs(halo.left+sequence+halo.right,parameters);
      const hits=expanded.hits.map(hit=>({...hit,start:hit.start-halo.left.length,end:hit.end-halo.left.length})).filter(hit=>hit.start<sequence.length&&hit.end>0);
      return {...expanded,hits,total:expanded.capped?null:hits.length,scope:'Loaded reference tile with up to 99-base boundary halo; only overlapping hits listed',coverage:{...expanded.coverage,haloBases:halo.left.length+halo.right.length,haloPartial:halo.partial}};
    });
    const baselineKey=JSON.stringify(['baseline-motifs',state.reference,parameters]);let baseline=cache.get(baselineKey);if(!baseline){baseline=scanMotifs(state.reference,parameters);cache.set(baselineKey,baseline);while(cache.size>12)cache.delete(cache.keys().next().value);}
    result.motifs={...scan,collection,thresholdPolicy:parameters.thresholdPolicy,comparison:input.domain==='reference'?{changes:scan.hits.map(hit=>({type:'retained',after:hit})),complete:!scan.capped}:compareMotifScans(baseline,scan,state)};
  }
  if(settings.orfs)result.orfs=reuse('orfs',settings.orfMinLength,()=>enumerateOrfs(sequence,{minLength:Number(settings.orfMinLength)||30}));
  if(settings.guides)result.guides=reuse('guides','NGG20',()=>guideCandidates(sequence));
  if(settings.primers)result.primers=reuse('primers',[range,settings.primerLength],()=>primerCandidates(sequence,validRange?range:null,{length:Number(settings.primerLength)||20}));
  if(transcript){result.transcript=transcriptContext(state,transcript);result.consequences=localConsequences(state,transcript);}
  return result;
}
