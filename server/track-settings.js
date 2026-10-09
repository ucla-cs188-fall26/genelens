// Presentation updates never accept replacement observations or provenance.
export function trackSettings(payload){
  const settings={};
  const invalid=message=>{throw Object.assign(new Error(message),{status:400});};
  for(const key of ['sample','aggregation','scalePolicy'])if(payload[key]!==undefined){
    if(payload[key]!==null&&(typeof payload[key]!=='string'||payload[key].length>256))invalid(`Invalid track ${key}.`);
    settings[key]=payload[key];
  }
  if(payload.pinned!==undefined){if(typeof payload.pinned!=='boolean')invalid('Invalid track pinned setting.');settings.pinned=payload.pinned;}
  if(payload.scaleLock!==undefined){
    const range=payload.scaleLock;
    if(range!==null&&(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||range[0]>0||range[1]<0||range[0]>=range[1]))invalid('Signal scale must be a finite increasing range containing zero.');
    settings.scaleLock=range;
  }
  return settings;
}
