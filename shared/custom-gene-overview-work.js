import {geneSourcePartial,geneSourceUnavailable,geneSourceCompleteness,geneSourceTrackIdentityCountsWork} from './gene-source-completeness.js';
import {isImportedTrack,importedRecordIdentity} from './import-source-context.js';
import {transcriptSpanSegments} from './transcript-presentation.js';
import {aggregateWorkingGeneBinsWork} from './custom-gene-overview.js';
import {projectionWorkControl} from './projection-work.js';
import {geneRegionPaletteWork} from './gene-region-palette.js';

const records=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
function* copyOwnWork(target,value,work){
 for(const key of Reflect.ownKeys(value)){const receipt=work.step('working-gene-metadata');if(receipt){yield receipt;work.check();}if(Object.getOwnPropertyDescriptor(value,key)?.enumerable)Object.defineProperty(target,key,{value:value[key],enumerable:true,writable:true,configurable:true});}
 return target;
}
function* eligibleWork(values,eligible,work){const selected=[];for(let index=0;index<values.length;index++){const receipt=work.step('working-gene-eligibility');if(receipt){yield receipt;work.check();}if(index in values&&eligible(values[index]))selected.push(values[index]);}return selected;}

/** Complete custom-overview construction from separately owned original and
 * projected tracks. Pure work only: it grants no source ownership. The producer
 * must admit source, projection, metadata and output costs before consuming it.
 * completeGenes is the full scientific source; overview.genes retains the
 * original individual geometry limit and explicit omitted-fragment counts. */
export function* prepareCustomGeneOverviewWork(state,canonical,tracks,{limit=4000}={},options={}){
 const work=projectionWorkControl(options);work.check();if(state.genome!=='custom')return {overview:null,completeGenes:[]};
 const origin=state.start,end=origin+state.sequence.length,genes=[],warnings=[],sources=[];let observed=0,unavailable=0,foreign=0,unmapped=0,invalid=0,partial=false,enabledGeneTracks=0,partialGeneTracks=0,unavailableGeneTracks=0,ambiguousGeneTracks=0,knownShadowedRecords=0,suppliedRecords=0;
 const identityCounts=yield* geneSourceTrackIdentityCountsWork(canonical,options);
 for(let trackIndex=0;trackIndex<tracks.length;trackIndex++){const track=tracks[trackIndex];
  let receipt=work.step('working-gene-track');if(receipt){yield receipt;work.check();}
  if(state.overlays?.[track.id]===false||state.overlays?.[track.kind]===false)continue;
  const eligible=feature=>track.kind==='genes'||['gene','mrna','transcript','transcript-model'].includes(String(feature.details?.featureType||'').toLowerCase());
  let original;for(const candidate of canonical){receipt=work.step('working-gene-original');if(receipt){yield receipt;work.check();}if(candidate.id===track.id){original=candidate;break;}}
  const originalGenes=yield* eligibleWork(records(original),eligible,work);
  let knownRecords=originalGenes.length;const ambiguous=(identityCounts.get(track.id)||0)>1;if(ambiguous){knownRecords=0;for(const feature of records(canonical[trackIndex])){receipt=work.step('working-gene-source-ambiguity');if(receipt){yield receipt;work.check();}if(eligible(feature))knownRecords++;}}if(!originalGenes.length&&track.kind!=='genes'&&!knownRecords)continue;if(ambiguous){ambiguousGeneTracks++;if(!originalGenes.length)knownShadowedRecords+=knownRecords;}suppliedRecords+=knownRecords;
  enabledGeneTracks++;const sourcePartial=geneSourcePartial(track)||geneSourcePartial(original),sourceUnavailable=geneSourceUnavailable(track)||geneSourceUnavailable(original);partialGeneTracks+=sourcePartial?1:0;unavailableGeneTracks+=sourceUnavailable?1:0;partial ||= sourcePartial||sourceUnavailable;observed+=originalGenes.length;sources.push({id:track.id,label:track.label||track.id,source:track.source,sourceVersion:track.sourceVersion});
  if(track.error)warnings.push(`${track.label||track.id}: ${track.error}`);
  if(!isImportedTrack(track)&&(['unavailable','error','failed','stale'].includes(track.status)||track.error)){unavailable+=originalGenes.length;warnings.push(`${track.label||track.id}: current gene evidence unavailable; saved records retained.`);continue;}
  if(isImportedTrack(track)&&!track.features.length){if(originalGenes.length&&!sourceUnavailable)unavailableGeneTracks++;unavailable+=originalGenes.length;for(const feature of originalGenes){receipt=work.step('working-gene-unavailable');if(receipt){yield receipt;work.check();}const identity=importedRecordIdentity(original,feature);if(identity.resolved&&(identity.assembly!==state.genome||identity.contig!==state.chrom))foreign++;else if(!identity.resolved)unmapped++;}continue;}
  if(!originalGenes.length)continue;
  const selected=yield* eligibleWork(track.features||[],eligible,work);
  for(let index=0;index<selected.length;index++){
   const feature=selected[index];receipt=work.step('working-gene-record');if(receipt){yield receipt;work.check();}
   if(['unmapped','stale','deleted-target'].includes(feature.mappingStatus)){unmapped++;continue;}
   const assemblies=[feature.genome,feature.assembly,feature.anchor?.assembly,feature.details?.genome,feature.details?.transcriptModel?.genome,track.genome,track.assembly,track.scope?.assembly,track.sourceScope?.assembly],contigs=[feature.chrom,feature.contig,feature.anchor?.contig,feature.details?.chrom,feature.details?.transcriptModel?.chrom,track.chrom,track.contig,track.scope?.contig,track.sourceScope?.contig];
   if(assemblies.includes(null)||contigs.includes(null)){unmapped++;continue;}
   if(assemblies.some(value=>value!==undefined&&value!==null&&value!==state.genome)||contigs.some(value=>value!==undefined&&value!==null&&value!==state.chrom)){foreign++;continue;}
   if(!Array.isArray(feature.mappedSegments)&&(!Number.isSafeInteger(feature.start)||!Number.isSafeInteger(feature.end)||feature.end<=feature.start)){invalid++;continue;}
   const sourceRecordId=feature.sourceRecordId||feature.id||`${track.id}:record:${index}`,sourceIdentity=JSON.stringify([track.id,sourceRecordId]),pieces=[];
   for(const piece of transcriptSpanSegments(feature)){receipt=work.step('working-gene-fragment');if(receipt){yield receipt;work.check();}if(!Number.isSafeInteger(piece.start)||!Number.isSafeInteger(piece.end)||piece.end<=piece.start)continue;const start=Math.max(origin,piece.start),finish=Math.min(end,piece.end);if(Number.isSafeInteger(start)&&Number.isSafeInteger(finish)&&finish>start){const clipped=yield* copyOwnWork({},piece,work);clipped.start=start;clipped.end=finish;pieces.push(clipped);}}
   if(!pieces.length){invalid++;continue;}
   for(let fragmentIndex=0;fragmentIndex<pieces.length;fragmentIndex++){
    const piece=pieces[fragmentIndex],gene=yield* copyOwnWork({},feature,work);yield* copyOwnWork(gene,piece,work);
    Object.assign(gene,{id:`${sourceIdentity}:fragment:${fragmentIndex}:${piece.start}`,sourceRecordId,sourceIdentity,track:track.id,trackLabel:track.label||track.id,source:track.source||feature.provenance?.source||'Observed working annotation',sourceVersion:track.sourceVersion||feature.provenance?.sourceVersion,genome:state.genome,chrom:state.chrom,coordinateDomain:'project',fragmentIndex,fragmentCount:pieces.length});genes.push(gene);
   }
  }
 }
 const groups=new Map();for(const gene of genes){const receipt=work.step('working-gene-group');if(receipt){yield receipt;work.check();}if(!groups.has(gene.sourceIdentity))groups.set(gene.sourceIdentity,[]);groups.get(gene.sourceIdentity).push(gene);}
 for(const fragments of groups.values())for(let index=0;index<fragments.length;index++){const receipt=work.step('working-gene-group-index');if(receipt){yield receipt;work.check();}fragments[index].fragmentIndex=index;fragments[index].fragmentCount=fragments.length;}
 if(foreign||unmapped||invalid)warnings.push(`Undisplayed records: ${foreign} foreign, ${unmapped} unmapped, ${invalid} invalid or outside working extent.`);
 const bins=yield* aggregateWorkingGeneBinsWork(genes,origin,state.sequence.length,128,options),palette=yield* geneRegionPaletteWork(genes,options),displayed=genes.slice(0,Math.max(0,Math.min(4000,limit)));work.check();
 const sourceCompleteness=geneSourceCompleteness({enabledGeneTracks,partialGeneTracks,unavailableGeneTracks,suppliedRecords,undisplayedRecords:unavailable+foreign+unmapped+invalid+knownShadowedRecords,ambiguousGeneTracks,knownShadowedRecords});
 return {completeGenes:genes,completeGeneColors:palette.colors,overview:{sourceCompleteness,genome:state.genome,chrom:state.chrom,size:state.sequence.length,coordinateOrigin:origin,coordinateDomain:'project',genes:displayed,regionColors:palette.colors.slice(0,displayed.length),identityColorPolicy:palette.policy,source:'Observed working gene annotation',sources,warnings,track:{id:'working-gene-overview',label:'Observed working gene annotation'},bins,truncated:unavailable+foreign+unmapped+invalid>0||partial||displayed.length<genes.length,counts:{observedRecords:observed,mappedSources:groups.size,totalFragments:genes.length,displayedFragments:displayed.length,omittedFragments:genes.length-displayed.length,unavailableRecords:unavailable,foreignRecords:foreign,unmappedRecords:unmapped,invalidOrOutsideRecords:invalid}}};
}
