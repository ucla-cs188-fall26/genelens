import {geneSourcePartial,geneSourceUnavailable,geneSourceCompleteness,geneSourceTrackIdentityCountsWork} from './gene-source-completeness.js';
import {projectImportedTracks,isImportedTrack,importedRecordIdentity} from './import-source-context.js';
import {transcriptSpanSegments,sortSegmentsWork} from './transcript-presentation.js';
import {projectionWorkControl} from './projection-work.js';
import {drainProjectionWork} from './projection-work.js';
import {geneRegionPaletteWork} from './gene-region-palette.js';

/** Cooperative counterpart for the owned custom-overview producer. The caller
 * funds the complete input, sort scratch, and bin work before consuming it.
 * Individual display limits never change the coverage denominator. */
export function* aggregateWorkingGeneBinsWork(genes,origin,size,binCount=128,options={}){
 const work=projectionWorkControl(options),values=[];
 for(const gene of genes){const receipt=work.step('working-gene-bin-source');if(receipt){yield receipt;work.check();}values.push(gene);}
 const sorted=yield* sortSegmentsWork(values,options),count=Math.min(binCount,size),bins=[];
 for(let index=0;index<count;index++){
  const start=origin+Math.floor(index*size/count),end=origin+Math.floor((index+1)*size/count),sources=new Set();let covered=0,coveredEnd=start;
  for(const gene of sorted){
   const receipt=work.step('working-gene-bin-overlap');if(receipt){yield receipt;work.check();}
   if(gene.start>=end)break;if(gene.end<=start)continue;sources.add(gene.sourceIdentity);const left=Math.max(start,gene.start),right=Math.min(end,gene.end);covered+=Math.max(0,right-Math.max(left,coveredEnd));coveredEnd=Math.max(coveredEnd,right);
  }
  if(sources.size)bins.push({start,end,geneCount:sources.size,coverage:covered/(end-start)});
 }
 work.check();return bins;
}

/** Exact full-evidence bins without allocating per-bin scientific member records. */
export function aggregateWorkingGeneBins(genes,origin,size,binCount=128){
 const sorted=[...genes].sort((a,b)=>a.start-b.start||a.end-b.end),count=Math.min(binCount,size),bins=[];
 for(let index=0;index<count;index++){
  const start=origin+Math.floor(index*size/count),end=origin+Math.floor((index+1)*size/count),sources=new Set();let covered=0,coveredEnd=start;
  for(const gene of sorted){if(gene.start>=end)break;if(gene.end<=start)continue;sources.add(gene.sourceIdentity);const left=Math.max(start,gene.start),right=Math.min(end,gene.end);covered+=Math.max(0,right-Math.max(left,coveredEnd));coveredEnd=Math.max(coveredEnd,right);}
  if(sources.size)bins.push({start,end,geneCount:sources.size,coverage:covered/(end-start)});
 }
 return bins;
}

/** Observed canonical working evidence only; records stay in absolute display coordinates. */
export function customGeneOverview(state,{limit=4000}={}){
 if(state.genome!=='custom')return null;
 const origin=state.start,end=origin+state.sequence.length,genes=[],warnings=[],sources=[];
 let observed=0,unavailable=0,foreign=0,unmapped=0,invalid=0,partial=false,enabledGeneTracks=0,partialGeneTracks=0,unavailableGeneTracks=0,ambiguousGeneTracks=0,knownShadowedRecords=0,suppliedRecords=0;
 const records=track=>Array.isArray(track?.features)?track.features:track?.features&&typeof track.features==='object'?[track.features]:[];
 const canonical=(state.tracks||[]).map(track=>({...track,features:records(track)}));
 const tracks=projectImportedTracks(canonical,state);
 const identityCounts=drainProjectionWork(geneSourceTrackIdentityCountsWork(canonical));
 tracks.forEach((track,trackIndex)=>{
  if(state.overlays?.[track.id]===false||state.overlays?.[track.kind]===false)return;
  const eligible=feature=>track.kind==='genes'||['gene','mrna','transcript','transcript-model'].includes(String(feature.details?.featureType||'').toLowerCase());
  const original=canonical.find(item=>item.id===track.id),originalGenes=records(original).filter(eligible);
  let knownRecords=originalGenes.length;const ambiguous=(identityCounts.get(track.id)||0)>1;if(ambiguous){knownRecords=0;for(const feature of records(canonical[trackIndex]))if(eligible(feature))knownRecords++;}if(!originalGenes.length&&track.kind!=='genes'&&!knownRecords)return;if(ambiguous){ambiguousGeneTracks++;if(!originalGenes.length)knownShadowedRecords+=knownRecords;}suppliedRecords+=knownRecords;
  enabledGeneTracks++;const sourcePartial=geneSourcePartial(track)||geneSourcePartial(original),sourceUnavailable=geneSourceUnavailable(track)||geneSourceUnavailable(original);partialGeneTracks+=sourcePartial?1:0;unavailableGeneTracks+=sourceUnavailable?1:0;partial ||= sourcePartial||sourceUnavailable;
  observed+=originalGenes.length;
  sources.push({id:track.id,label:track.label||track.id,source:track.source,sourceVersion:track.sourceVersion});
  if(track.error)warnings.push(`${track.label||track.id}: ${track.error}`);
  if(!isImportedTrack(track)&&(['unavailable','error','failed','stale'].includes(track.status)||track.error)){unavailable+=originalGenes.length;warnings.push(`${track.label||track.id}: current gene evidence unavailable; saved records retained.`);return;}
  if(isImportedTrack(track)&&!track.features.length){if(originalGenes.length&&!sourceUnavailable)unavailableGeneTracks++;unavailable+=originalGenes.length;for(const feature of originalGenes){const identity=importedRecordIdentity(original,feature);if(identity.resolved&&(identity.assembly!==state.genome||identity.contig!==state.chrom))foreign++;else if(!identity.resolved)unmapped++;}return;}
  if(!originalGenes.length)return;
  (track.features||[]).filter(eligible).forEach((feature,index)=>{
   if(['unmapped','stale','deleted-target'].includes(feature.mappingStatus)){unmapped++;return;}
   const assemblies=[feature.genome,feature.assembly,feature.anchor?.assembly,feature.details?.genome,feature.details?.transcriptModel?.genome,track.genome,track.assembly,track.scope?.assembly,track.sourceScope?.assembly],contigs=[feature.chrom,feature.contig,feature.anchor?.contig,feature.details?.chrom,feature.details?.transcriptModel?.chrom,track.chrom,track.contig,track.scope?.contig,track.sourceScope?.contig];
   if(assemblies.includes(null)||contigs.includes(null)){unmapped++;return;}
   if(assemblies.some(value=>value!==undefined&&value!==null&&value!==state.genome)||contigs.some(value=>value!==undefined&&value!==null&&value!==state.chrom)){foreign++;return;}
   if(!Array.isArray(feature.mappedSegments)&&(!Number.isSafeInteger(feature.start)||!Number.isSafeInteger(feature.end)||feature.end<=feature.start)){invalid++;return;}
   const sourceRecordId=feature.sourceRecordId||feature.id||`${track.id}:record:${index}`,sourceIdentity=JSON.stringify([track.id,sourceRecordId]);
   const pieces=transcriptSpanSegments(feature).flatMap(piece=>{
    if(!Number.isSafeInteger(piece.start)||!Number.isSafeInteger(piece.end)||piece.end<=piece.start)return [];
    const start=Math.max(origin,piece.start),finish=Math.min(end,piece.end);
    return Number.isSafeInteger(start)&&Number.isSafeInteger(finish)&&finish>start?[{...piece,start,end:finish}]:[];
   });
   if(!pieces.length){invalid++;return;}
   pieces.forEach((piece,fragmentIndex)=>genes.push({...feature,...piece,id:`${sourceIdentity}:fragment:${fragmentIndex}:${piece.start}`,sourceRecordId,sourceIdentity,track:track.id,trackLabel:track.label||track.id,source:track.source||feature.provenance?.source||'Observed working annotation',sourceVersion:track.sourceVersion||feature.provenance?.sourceVersion,genome:state.genome,chrom:state.chrom,coordinateDomain:'project',fragmentIndex,fragmentCount:pieces.length}));
  });
 });
 const groups=new Map();for(const gene of genes){if(!groups.has(gene.sourceIdentity))groups.set(gene.sourceIdentity,[]);groups.get(gene.sourceIdentity).push(gene);}
 for(const fragments of groups.values())fragments.forEach((gene,index)=>{gene.fragmentIndex=index;gene.fragmentCount=fragments.length;});
 const unique=groups.size;
 if(foreign||unmapped||invalid)warnings.push(`Undisplayed records: ${foreign} foreign, ${unmapped} unmapped, ${invalid} invalid or outside working extent.`);
 const sourceCompleteness=geneSourceCompleteness({enabledGeneTracks,partialGeneTracks,unavailableGeneTracks,suppliedRecords,undisplayedRecords:unavailable+foreign+unmapped+invalid+knownShadowedRecords,ambiguousGeneTracks,knownShadowedRecords});
 const full={sourceCompleteness,genome:state.genome,chrom:state.chrom,size:state.sequence.length,coordinateOrigin:origin,coordinateDomain:'project',genes,source:'Observed working gene annotation',sources,warnings,track:{id:'working-gene-overview',label:'Observed working gene annotation'},truncated:unavailable+foreign+unmapped+invalid>0||partial};
 // Aggregate all eligible fragments before applying the individual geometry budget.
 const bins=aggregateWorkingGeneBins(genes,origin,state.sequence.length);
 const displayed=genes.slice(0,Math.max(0,Math.min(4000,limit)));
 const palette=drainProjectionWork(geneRegionPaletteWork(genes));
 return {...full,genes:displayed,regionColors:palette.colors.slice(0,displayed.length),identityColorPolicy:palette.policy,bins,truncated:full.truncated||displayed.length<genes.length,counts:{observedRecords:observed,mappedSources:unique,totalFragments:genes.length,displayedFragments:displayed.length,omittedFragments:genes.length-displayed.length,unavailableRecords:unavailable,foreignRecords:foreign,unmappedRecords:unmapped,invalidOrOutsideRecords:invalid}};
}
