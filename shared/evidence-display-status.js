/** Coverage labels never infer a completed assay from absent metadata. */
export function evidenceDisplayStatus(track) {
  return `${track.status||'unknown'}${track.truncated?' · partial':''}${track.versionStatus==='unverified'?' · source version unverified':track.versionStatus==='conflicting'?' · conflicting source versions':''}`;
}
export function emptyEvidenceMessage(track) {
  if(['failed','unsupported','unavailable'].includes(track.status))return 'Unavailable';
  if(!track.truncated&&!track.viewportCoverage?.partial&&track.completeness?.complete!==false&&(track.status==='empty'||track.completeness?.complete===true))return 'No records in covered interval';
  return 'Coverage unresolved · no loaded records';
}
