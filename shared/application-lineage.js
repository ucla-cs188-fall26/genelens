export function applicationLineage() {
  const value=typeof __BIOLENS_BUILD__!=='undefined'?__BIOLENS_BUILD__
    :globalThis[Symbol.for('biolens.application-lineage')];
  return structuredClone(value??{name:'BioLens',version:null,revision:null,sourceTreeSha256:null,status:'unknown-uninstrumented-runtime'});
}
