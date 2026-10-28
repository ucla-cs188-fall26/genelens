import {projectionWorkControl} from './projection-work.js';
/** Flags describe supplied annotation evidence, never biological absence. */
export function geneSourcePartial(track){return track?.partial===true||!!track?.truncated||track?.completeness==='partial'||track?.completeness?.complete===false||track?.viewportCoverage?.partial===true||track?.status==='partial';}
export function geneSourceUnavailable(track){return ['unavailable','error','failed','stale'].includes(track?.status)||!!track?.error;}
export function* geneSourceTrackIdentityCountsWork(canonical,options={}){const work=projectionWorkControl(options),counts=new Map();for(const track of canonical){const receipt=work.step('working-gene-source-identity');if(receipt){yield receipt;work.check();}const id=track?.id;counts.set(id,(counts.get(id)||0)+1);}work.check();return counts;}
export function geneSourceCompleteness({enabledGeneTracks,partialGeneTracks,unavailableGeneTracks,suppliedRecords,undisplayedRecords,ambiguousGeneTracks=0,knownShadowedRecords=0}){
 const status=!enabledGeneTracks||unavailableGeneTracks===enabledGeneTracks?'unavailable':partialGeneTracks||unavailableGeneTracks||undisplayedRecords||ambiguousGeneTracks?'partial':'complete';
 return Object.freeze({scope:'current-supplied-gene-annotations',status,complete:status==='complete',enabledGeneTracks,partialGeneTracks,unavailableGeneTracks,suppliedRecords,undisplayedRecords,ambiguousGeneTracks,knownShadowedRecords,ambiguityReason:ambiguousGeneTracks?'duplicate-track-identity-original-first-match':null});
}
