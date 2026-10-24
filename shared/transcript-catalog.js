import {overlappingTranscripts,transcriptSelectionKey} from './transcript-selection.js';
import {readSelectedEvidenceSourceRegistration} from './evidence-selected-source.js';

/** One bounded catalog snapshot; callers replace immutable tracks on updates. */
export function createTranscriptCatalogReader(parseModel) {
  let priorTracks, catalog, sources=[];
  const parsedFeatures=new WeakMap();
  const read=tracks => {
    if(tracks!==priorTracks){
      sources=[];
      catalog=tracks.flatMap(track=>{
        const features=track.features;
        if(!features)return [];
        // Match the previous flatMap behavior for a single legacy feature;
        // only immutable feature arrays participate in the weak cache.
        if(!Array.isArray(features)){const parsed=parseModel(features),models=parsed?[parsed]:[];sources.push({track,models});return models;}
        let parsed=parsedFeatures.get(features);
        if(!parsed){parsed=features.map(feature=>parseModel(feature)).filter(Boolean);parsedFeatures.set(features,parsed);}
        sources.push({track,models:parsed});return parsed;
      });
      priorTracks=tracks;
    }
    return catalog;
  };
  read.sources=()=>sources;
  return read;
}

// Optional scheduling only. Scientific catalog deduplication remains unchanged.
export function selectTranscriptPrioritySource(sources,{preferredTranscript,selectedModel,workspaceId,genome,chrom,start,end}){
 const modelKey=preferredTranscript||(selectedModel?transcriptSelectionKey(selectedModel):'');if(!modelKey)return null;
 const candidates=new Map();
 for(const {track,models}of sources){const key=readSelectedEvidenceSourceRegistration(track,{workspaceId})?.sourceKey;if(!key||(track.assembly||track.genome)!==genome)continue;
  for(const model of overlappingTranscripts(models,{genome,chrom,start,end}))if(transcriptSelectionKey(model)===modelKey)candidates.set(key,{track,model,modelKey,sourceKey:key});
 }
 return candidates.size===1?[...candidates.values()][0]:null;
}

export function selectTranscriptCatalog(catalog, selectedModel, scope) {
  // Preserve original duplicate precedence: catalog evidence replaces a selected
  // copy with the same exact source/version/geometry identity, not just its name.
  return overlappingTranscripts([selectedModel,...catalog],scope);
}
