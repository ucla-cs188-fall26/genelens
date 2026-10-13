// Metadata only: shared by generic and specialized renderers without importing
// scientific engines or creating a rendering-module dependency cycle.
export const RESULT_ADAPTERS = Object.freeze({
  'crispr':'oriented-guide-sites','minimal-guides':'oriented-guide-sites','multiplex-crispr':'oriented-guide-sites','population-crispr':'oriented-guide-sites',
  primer:'paired-sites', 'multiplex-pcr':'paired-sites', motif:'sequence-intervals',
  codon:'sequence-proposal', assembly:'sequence-proposal',
  knockout:'declared-source-anchors', 'variant-panel':'declared-source-anchors', regulatory:'declared-source-anchors',
  metabolic:'nonspatial-fluxes',sequencing:'nonspatial-allocation',haplotype:'nonspatial-binary-haplotypes',breeding:'nonspatial-cross-plan',ancestry:'nonspatial-population-likelihoods',
  'ancestry-classifier':'nonspatial-reference-group-classification',
  rare:'declared-source-anchors',tissue:'declared-source-anchors',nanopore:'separate-synthetic-coordinate-space',
});

export function hasGuideSceneContract(manifest) {
  return manifest?.scope==='sequence' && RESULT_ADAPTERS[manifest.module]==='oriented-guide-sites';
}
