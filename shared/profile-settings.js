import {verifiedJasparCatalog} from './jaspar-library.js';
export const PROFILE_SETTINGS_HANDLER='settings.jaspar.profile';
const prefix=PROFILE_SETTINGS_HANDLER+':',cache=new WeakMap();
export function profileSettingsId(sha256,id){return /^[0-9a-f]{64}$/.test(sha256)&&/^MA\d+\.\d+$/.test(id)?prefix+sha256+':'+id:null;}
export function parseProfileSettingsId(id){const match=typeof id==='string'&&id.match(/^settings\.jaspar\.profile:([0-9a-f]{64}):(MA\d+\.\d+)$/);return match?{sha256:match[1],id:match[2]}:null;}
function catalog(claim){
 try{if(!claim||claim.status!==undefined&&claim.status!=='ready'||claim.isCurrent?.()!==true)return null;return verifiedJasparCatalog(claim.library);}catch{return null;}
}
function currentRow(record,row,index){const value=row.original;return record.motifs[index]===value&&value.id===row.id&&value.name===row.name&&value.width===row.width&&value.supported===row.supported&&value.version===row.version;}
function rows(record,base){
 let value=cache.get(record);if(value)return value;
 value=Object.freeze(record.rows.map(row=>Object.freeze({...base,id:profileSettingsId(record.sha256,row.id),label:`JASPAR ${row.id} · ${row.name} selection`,path:`Settings > JASPAR ${row.id} · ${row.name} selection`,keywords:Object.freeze(['settings','jaspar','profile',row.id.toLowerCase(),row.name.toLowerCase()]),focusTarget:profileSettingsId(record.sha256,row.id),destination:profileSettingsId(record.sha256,row.id),scope:`Verified JASPAR ${record.sha256} / ${row.id}`,persistence:'Existing selected profile IDs; arrival never changes selection'})));
 cache.set(record,value);return value;
}
export function resolveProfileSetting(id,claim,base){
 const parsed=parseProfileSettingsId(id),record=catalog(claim);if(!parsed||!record||parsed.sha256!==record.sha256)return null;
 const index=record.rows.findIndex(row=>row.id===parsed.id);return index>=0&&currentRow(record,record.rows[index],index)?rows(record,base)[index]:null;
}
export function verifiedProfileTarget(id,library){
 const parsed=parseProfileSettingsId(id),record=verifiedJasparCatalog(library);if(!parsed||!record||parsed.sha256!==record.sha256)return null;
 const index=record.rows.findIndex(row=>row.id===parsed.id);return index>=0&&currentRow(record,record.rows[index],index)?record.rows[index].original:null;
}
export function searchProfileSettings(query,claim,base,limit=40){
 const record=catalog(claim),words=String(query).slice(0,256).toLocaleLowerCase().trim().split(/\s+/).filter(Boolean),selected=[];let matching=0;
 if(record&&words.length){const descriptors=rows(record,base);for(let index=0;index<descriptors.length;index++){const row=descriptors[index];if(!currentRow(record,record.rows[index],index)||!words.every(word=>[row.label,row.path,...row.keywords].join(' ').toLocaleLowerCase().includes(word)))continue;matching++;if(selected.length<limit)selected.push(row);}}
 return {rows:selected,matching,shown:selected.length};
}
