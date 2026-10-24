import {selectedEvidenceDependencyCurrent,readSelectedEvidenceSourceRegistration} from './evidence-selected-source.js';

const bindings=new WeakMap();
const current=read=>{try{return read()===true;}catch{return false;}};

// Metadata presentation only. Bind/clear/retire run in producer effects or
// delivery callbacks; reading a status never changes ownership during render.
export function createSelectedEvidenceDependencyStateOwner(){
 const owner={live:true,generation:{}};
 return Object.freeze({
  bind(state,{dependency,isCurrent,sourceKey,workspaceId}={}){
   const generation=owner.generation={};
   if(!state||typeof state!=='object'||Array.isArray(state))return state;
   const bound=Object.freeze({...state});
   if(owner.live&&typeof isCurrent==='function'&&typeof sourceKey==='string'&&typeof workspaceId==='string'&&selectedEvidenceDependencyCurrent(dependency,{sourceKey,workspaceId})&&owner.live&&owner.generation===generation)bindings.set(bound,{owner,generation,dependency,isCurrent,sourceKey,workspaceId});
   return bound;
  },
  clear(){owner.generation={};},
  retire(){owner.live=false;owner.generation={};},
 });
}

export function readSelectedEvidenceDependencyState(state,track){
 const entry=state&&bindings.get(state);
 if(!entry||!entry.owner.live||entry.owner.generation!==entry.generation)return null;
 if(!selectedEvidenceDependencyCurrent(entry.dependency,entry)||!current(entry.isCurrent)||readSelectedEvidenceSourceRegistration(track,{workspaceId:entry.workspaceId})?.sourceKey!==entry.sourceKey||!selectedEvidenceDependencyCurrent(entry.dependency,entry))return null;
 return entry.owner.live&&entry.owner.generation===entry.generation?state:null;
}
