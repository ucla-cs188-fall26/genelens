// Presentation of the already-bound local output only. No scan, model choice,
// source registration, saved-result promotion, or scientific mutation.
export function automaticMotifStatus({analysis,settings,collection,enabled}){
 const status=analysis.status,layerState=analysis.result?.layerStates?.motifs;
 const unavailable=message=>({message:'Motifs: '+message,inspectable:false});
 if(!enabled)return unavailable('unavailable in this context.');
 if(!settings.motifs)return unavailable('off.');
 if(settings.paused||status==='paused')return unavailable('paused. Retained output is not an active prediction layer.');
 if(settings.catalogPending||status==='loading profile collection')return unavailable('loading the selected profile collection.');
 if(!collection||settings.motifBankQuarantined)return unavailable('choose a compatible collection; no scan is established.');
 if(status==='failed'||analysis.error||layerState?.status==='failed')return unavailable('failed. See individual analysis refresh controls for details.');
 if(layerState?.status==='paused-stale')return unavailable('paused; retained output is stale.');
 if(layerState?.status==='paused-current'||!layerState&&settings.layers?.motifs?.paused)return unavailable('paused. Retained output is not an active prediction layer.');
 if(layerState?.status==='stale')return unavailable('stale; current output is not established.');
 if(status==='pending'||analysis.result?.presentation?.status==='partial-pending')return unavailable('pending; current output is not established.');
 if(status!=='ready')return unavailable('current source or output is unavailable.');
 const layer=analysis.result?.motifs;
 if(!layer||layerState&&layerState.status!=='ready'||!Array.isArray(layer.hits))return unavailable('current output is unavailable.');
 const paused=layerState?.paused?'; automatic refresh is paused':'';
 if(layer.capped||layer.total==null)return {message:`Motifs: current${paused} · ${layer.hits.length} listed model/position predictions; ${layer.capped?'capped, ':''}non-exhaustive output; total not established.`,inspectable:true};
 if(!Number.isSafeInteger(layer.total)||layer.total<0)return unavailable('current prediction count is unavailable.');
 const coverage=layer.coverage,known=coverage&&['windows','evaluated','skipped'].every(key=>Number.isSafeInteger(coverage[key])&&coverage[key]>=0)&&coverage.evaluated+coverage.skipped===coverage.windows;
 if(layer.total===0&&(!known||coverage.evaluated===0))return {message:`Motifs: current${paused} · no evaluated motif matches are established; absence is unresolved.`,inspectable:true};
 return {message:`Motifs: current${paused} · ${layer.total} model/position predictions${layer.total===0?' in evaluated windows':''}.${known&&coverage.skipped?' Skipped windows remain unknown.':''}`,inspectable:true};
}
