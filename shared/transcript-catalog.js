import {overlappingTranscripts} from './transcript-selection.js';

/** One bounded catalog snapshot; callers replace immutable tracks on updates. */
export function createTranscriptCatalogReader(parseModel) {
  let priorTracks, catalog;
  return tracks => {
    if(tracks!==priorTracks){
      catalog=tracks.flatMap(track=>track.features||[]).map(parseModel).filter(Boolean);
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
