// Workspace-local presentation IDs are not provider lookup IDs. Legacy IDs stay
// unchanged; unknown assembly never proves equivalence with a selected catalog.
export function evidenceSourceIdentity(track){
 const assembly=track?.assembly||track?.genome;
 if(typeof assembly!=='string'||!assembly||track?.source!=='UCSC')return null;
 const catalogId=track.catalogId||track.id;
 if(typeof catalogId!=='string'||!catalogId)return null;
 return {assembly,source:'UCSC',hubUrl:track.hubUrl||null,catalogId,
  sourceTrack:track.sourceTrack||catalogId,
  sample:Object.hasOwn(track,'sourceSample')?track.sourceSample:track.sample??null,
  snapshotId:track.snapshotId??null};
}
export function sameEvidenceSource(a,b){
 const left=evidenceSourceIdentity(a),right=evidenceSourceIdentity(b);
 return !!left&&!!right&&JSON.stringify(left)===JSON.stringify(right);
}
export function evidenceProviderId(track){return track.catalogId||track.id;}
export function selectCoreEvidence(catalog){
 const available=catalog.filter(track=>track.compatibility?.state==='available');
 const gene=available.find(track=>(track.sourceTrack||track.id)==='ncbiRefSeqCurated')||available.find(track=>track.compatibility?.renderer==='gene');
 const conservation=available.find(track=>(track.sourceTrack||track.id)==='phastCons100way');
 return [gene&&{...gene,kind:'genes'},conservation&&{...conservation,kind:'conservation'}].filter(Boolean);
}
