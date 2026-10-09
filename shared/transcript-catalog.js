import {overlappingTranscripts} from './transcript-selection.js';

/** One bounded catalog snapshot; callers replace immutable tracks on updates. */
export function createTranscriptCatalogReader(parseModel) {
  let priorTracks, catalog;
  const parsedFeatures=new WeakMap();
  return tracks => {
    if(tracks!==priorTracks){
      catalog=tracks.flatMap(track=>{
        const features=track.features;
        if(!features)return [];
        // Match the previous flatMap behavior for a single legacy feature;
        // only immutable feature arrays participate in the weak cache.
        if(!Array.isArray(features)){const parsed=parseModel(features);return parsed?[parsed]:[];}
        let parsed=parsedFeatures.get(features);
        if(!parsed){parsed=features.map(feature=>parseModel(feature)).filter(Boolean);parsedFeatures.set(features,parsed);}
        return parsed;
      });
      priorTracks=tracks;
    }
    return catalog;
  };
}

export function selectTranscriptCatalog(catalog, selectedModel, scope) {
  // Preserve original duplicate precedence: catalog evidence replaces a selected
  // copy with the same exact source/version/geometry identity, not just its name.
  return overlappingTranscripts([selectedModel,...catalog],scope);
}
