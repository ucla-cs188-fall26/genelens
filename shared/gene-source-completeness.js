/** Flags describe supplied annotation evidence, never biological absence. */
export function geneSourcePartial(track){return track?.partial===true||!!track?.truncated||track?.completeness==='partial'||track?.completeness?.complete===false||track?.viewportCoverage?.partial===true||track?.status==='partial';}
export function geneSourceUnavailable(track){return ['unavailable','error','failed','stale'].includes(track?.status)||!!track?.error;}
export function geneSourceCompleteness({enabledGeneTracks,partialGeneTracks,unavailableGeneTracks,suppliedRecords,undisplayedRecords}){
 const status=!enabledGeneTracks||unavailableGeneTracks===enabledGeneTracks?'unavailable':partialGeneTracks||unavailableGeneTracks||undisplayedRecords?'partial':'complete';
 return Object.freeze({scope:'current-supplied-gene-annotations',status,complete:status==='complete',enabledGeneTracks,partialGeneTracks,unavailableGeneTracks,suppliedRecords,undisplayedRecords});
}
