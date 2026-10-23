/** Comparability requires an explicit exact unit declaration. Names and track
 * labels are never interpreted as units; unknown units cannot form a group. */
export function declaredSignalUnits(track){
  const value=track.units??track.metadata?.units;
  if(typeof value!=='string')return null;
  const units=value.trim();
  return !units||/^(unknown|unspecified|unavailable|n\/?a|none|arbitrary|arbitrary units|a\.?u\.?)$/i.test(units)?null:units;
}
/** Automatic geometry never establishes cross-source comparability. Explicit
 * user-approved locks already travel with each track and remain untouched. */
export function independentSignalScales(tracks){return tracks.map(track=>track.sharedScale?{...track,sharedScale:false}:track);}
export function signalScaleGroups(tracks){
  const groups=new Map();for(const track of tracks){const units=declaredSignalUnits(track);if(!units)continue;const group=groups.get(units)||[];group.push(track);groups.set(units,group);}
  return [...groups].filter(([,tracks])=>tracks.length>=2).map(([units,tracks])=>({units,tracks}));
}
export function validateSharedSignalScale(tracks,scale){
  if(!Array.isArray(tracks)||tracks.length<2||new Set(tracks.map(track=>track.id)).size!==tracks.length)throw new Error('Select at least two distinct comparable signal tracks.');
  const units=declaredSignalUnits(tracks[0]);if(!units||tracks.some(track=>declaredSignalUnits(track)!==units))throw new Error('Shared scaling requires identical explicitly declared units.');
  if(scale!==null&&(!Array.isArray(scale)||scale.length!==2||!scale.every(Number.isFinite)||scale[0]>0||scale[1]<0||scale[0]>=scale[1]))throw new Error('Shared scale must be a finite increasing range containing zero.');
  return {units,trackIds:tracks.map(track=>track.id),scaleLock:scale===null?null:[...scale]};
}
/** The same eligibility predicate used by the original signal renderer. */
export function isSignalTrack(track){
  return /wig/i.test(track.type || "") || ["conservation", "acetylation"].includes(track.kind);
}

