import {LOCAL_LAYERS,localLayerEnabled} from './local-layer-state.js';
const finish=(known,layers)=>Object.freeze({known,complete:known&&layers.every(layer=>layer.status==='ready'),empty:known&&layers.length===0,layers:Object.freeze(layers.map(Object.freeze))});
/** Private local diagnostic metadata, not a substitute for scientific READ authority. */
export function acquisitionLayerPlan({known,intents,tracks,start,end,residentSources=new Map()}){
 if(known!==true||!Array.isArray(intents)||!Array.isArray(tracks)||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return finish(false,[]);
 const counts=new Map(),outputs=new Map();for(const intent of intents)counts.set(intent.id,(counts.get(intent.id)||0)+1);for(const track of tracks){const prior=outputs.get(track.id);outputs.set(track.id,prior?{count:prior.count+1,track:null}:{count:1,track});}
 return finish(true,intents.map(intent=>{const matching=outputs.get(intent.id),track=matching?.count===1?matching.track:null;let status='pending';
  if(counts.get(intent.id)!==1||matching?.count>1)status='unavailable';
  else if(track){const resident=residentSources.get(intent.id)===track&&!track.vcfDataset&&Array.isArray(track.features),coverage=track.viewportCoverage,version=track.versionStatus==='consistent'&&typeof track.sourceVersion==='string'&&track.sourceVersion&&track.sourceVersion!=='not supplied'&&(!intent.sourceVersion||intent.sourceVersion===track.sourceVersion),covered=coverage&&coverage.start<=start&&coverage.end>=end&&coverage.partial===false;
   if(['failed','unavailable','unsupported','cancelled'].includes(track.status))status=track.status==='failed'?'failed':'unavailable';else if(track.truncated===true||track.partial===true||track.completeness?.complete===false||track.viewportCoverage?.partial===true)status='partial';else if(resident&&!track.status)status='ready';else if(['complete','empty','ready'].includes(track.status)&&track.completeness?.complete===true&&covered&&version)status='ready';else if(['failed','unavailable','unsupported','cancelled'].includes(track.status))status=track.status==='failed'?'failed':'unavailable';else if(track.status==='partial')status='partial';
  }return {id:intent.id,status};}));
}
export function automaticLayerPlan({input,result,current,status,enabled=true}){
 if(!input||!input.settings||enabled!==true)return finish(false,[]);
 const expected=LOCAL_LAYERS.filter(layer=>localLayerEnabled(input,layer));
 const haloIncomplete=input.domain==='reference'&&input.settings.motifs&&(!input.coverage?.halo||typeof input.coverage.halo!=='object'||input.coverage.halo.partial!==false);
 return finish(true,expected.map(id=>({id,status:id==='motifs'&&haloIncomplete?'partial':input.settings.paused||input.settings.layers?.[id]?.paused?'paused':status==='failed'?'failed':current===true&&status==='ready'&&result?.presentation?.status!=='partial-pending'&&result?.presentation?.status!=='stale'&&result?.layerStates?.[id]?.status==='ready'?'ready':result?.layerStates?.[id]?.status==='failed'?'failed':'pending'})));
}
export function createOwnedNavigationLayerReader({isCurrent,read,planIdentity=Object.freeze({})}){
 if(typeof isCurrent!=='function'||typeof read!=='function')throw TypeError('Current owner and exact producer reader required.');let live=true;
 const current=()=>{try{return live&&isCurrent()===true;}catch{return false;}};
 return Object.freeze({planIdentity,isCurrent:current,read(){if(!current())return null;let value;try{value=read();}catch{return null;}return current()?value:null;},dispose(){live=false;}});
}
