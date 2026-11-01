// Presentation identity only; never source authority or biological confidence.
export const AUTOMATIC_MOTIF_COLOR='#ffd166';
export const AUTOMATIC_MOTIF_OUTLINE='#71501a';
export const AUTOMATIC_MOTIF_SWATCH_STYLE=Object.freeze({display:'inline-block',width:'.6em',height:'.6em',marginRight:'.35em',background:AUTOMATIC_MOTIF_COLOR,border:'1px solid '+AUTOMATIC_MOTIF_OUTLINE});
export const isGeneratedAutomaticMotifTrack=track=>track?.id==='automatic-motifs'&&track.kind==='custom'&&track.source==='Local versioned motif scan'&&track.label==='Automatic motifs \u00b7 predictions';
export const automaticMotifPresentationColor=(track,fallback)=>isGeneratedAutomaticMotifTrack(track)?AUTOMATIC_MOTIF_COLOR:fallback;
