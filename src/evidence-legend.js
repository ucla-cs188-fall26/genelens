import {isGeneratedAutomaticMotifTrack} from '../shared/automatic-motif-presentation.js';
import {motifLaneCaption} from '../shared/motif-lane-names.js';
import {isSignalTrack,signalScaleLabel} from './track-projection.js';
import {evidenceCoverageLabel} from '../shared/evidence.js';

export function trackContextLabel(track){
 if(track.kind==='methylation'&&!isSignalTrack(track))return 'Methylation sites/probes (not beta values)';
 return track.kind==='acetylation'?'Acetylation':track.kind==='genes'?'Gene annotations':track.kind;
}

/** One unchanged scientific legend for spatial and readable screen consumers. */
export function evidenceLegend(track){
 return `${trackContextLabel(track)} · ${track.label||track.id} · ${track.visibleCount} observed records / ${track.features.length} displayed records or summaries${track.signal?` · ${track.sharedScale?'shared':'independent'} scale ${signalScaleLabel(track,track.maximum)}${track.units?` ${track.units}`:' (units unspecified)'} · baseline 0; gaps unknown`:''}${evidenceCoverageLabel(track)?` · ${evidenceCoverageLabel(track)}`:''}`;
}

// Shorten only the exact generated local motif lane; original source/legend stays full.
export const evidenceSpatialTitle=track=>{
 if(!isGeneratedAutomaticMotifTrack(track))return `${trackContextLabel(track)} \u00b7 ${track.label||track.id}`;
 // Name what was matched; an unnamed mark reads as an unexplained blob.
 const names=motifLaneCaption(track.features);
 return names?`Motifs · ${names}`:'Motif predictions';
};
