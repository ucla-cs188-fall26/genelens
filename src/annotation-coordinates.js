export const annotationCoordinates = annotation => annotation.anchor?.domain === 'reference'
  ? `${annotation.anchor.assembly} ${annotation.anchor.contig}:${annotation.start + 1}–${annotation.end} · Reference`
  : annotation.anchor?.kind === 'boundary' ? `Project boundary ${annotation.start}` : `Project ${annotation.start + 1}–${annotation.end}`;
