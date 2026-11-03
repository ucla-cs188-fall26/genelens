// Presentation identity only; never source authority or biological confidence.
export const AUTOMATIC_MOTIF_COLOR='#ffd166';
export const AUTOMATIC_MOTIF_OUTLINE='#71501a';
export const AUTOMATIC_MOTIF_SWATCH_STYLE=Object.freeze({display:'inline-block',width:'.6em',height:'.6em',marginRight:'.35em',background:AUTOMATIC_MOTIF_COLOR,border:'1px solid '+AUTOMATIC_MOTIF_OUTLINE});
// Wide (overview) views relabel non-gene lanes "<label> (loaded interval only)";
// that copy is still the generated motif lane and keeps its title and colour.
const GENERATED_MOTIF_LABEL='Automatic motifs \u00b7 predictions';
export const isGeneratedAutomaticMotifTrack=track=>track?.id==='automatic-motifs'&&track.kind==='custom'&&track.source==='Local versioned motif scan'&&(track.label===GENERATED_MOTIF_LABEL||track.label===GENERATED_MOTIF_LABEL+' (loaded interval only)');
export const automaticMotifPresentationColor=(track,fallback)=>isGeneratedAutomaticMotifTrack(track)?AUTOMATIC_MOTIF_COLOR:fallback;
