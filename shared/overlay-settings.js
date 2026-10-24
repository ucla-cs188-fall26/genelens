import {evidenceSourceIdentity} from './evidence-source-identity.js';
import {sourceCommandOrdinals,sourceCommandName,sourceCommandPresentation} from './source-command-presentation.js';

export const OVERLAY_SETTINGS_HANDLER='settings.layers.overlay';
const prefix=OVERLAY_SETTINGS_HANDLER+':',bytes=value=>new TextEncoder().encode(value).length;
const categories={genes:'Genes & transcripts',acetylation:'Histone acetylation',methylation:'Methylation probe locations',conservation:'Conservation',crispr:'CRISPR guide designs'};
const text=(value,max=1024)=>typeof value==='string'&&value.length>0&&bytes(value)<=max;
const hash=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value),optionalHash=value=>value===null||hash(value);
const sourceKeys=['assembly','source','hubUrl','catalogId','sourceTrack','sample','snapshotId'];
const opaquePrefix=prefix+'opaque:',handles=new WeakMap();
let handleScope=0;
const parseOpaque=id=>typeof id==='string'&&id.length<128&&/^settings\.layers\.overlay:opaque:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[1-9]\d*:(?:0|[1-9]\d*)$/.test(id)?{opaque:true}:null;
function freezeMetadata(value){if(value&&typeof value==='object'){Object.values(value).forEach(freezeMetadata);Object.freeze(value);}return value;}
function validRole(role,key,bounded=true){
 const field=bounded?text:value=>typeof value==='string'&&value.length>0;
 const optional=value=>value===null||field(value),scalar=value=>optional(value)||typeof value==='number'&&Number.isFinite(value);
 if(!Array.isArray(role))return false;
 if(role[0]==='category')return role.length===2&&Object.hasOwn(categories,key)&&role[1]===key;
 if(role[0]==='unresolved')return role.length===2&&!Object.hasOwn(categories,key)&&role[1]===key;
 if(role[0]==='category+source')return role.length===3&&Object.hasOwn(categories,key)&&role[1]===key&&['ucsc','import','legacy'].includes(role[2]?.[0])&&validRole(role[2],key,bounded);
 if(role[0]==='ucsc'){
  const value=role[1];return role.length===3&&value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).join('|')===sourceKeys.join('|')&&field(value.assembly)&&value.source==='UCSC'&&optional(value.hubUrl)&&field(value.catalogId)&&field(value.sourceTrack)&&optional(value.sample)&&optional(value.snapshotId)&&scalar(role[2]);
 }
 if(role[0]==='legacy')return role.length===8&&role[1]===key&&role.slice(1).every((value,index)=>index===4?scalar(value):optional(value));
 if(role[0]==='import')return role.length===18&&field(role[1])&&role[2]==='biolens-import-context/1'&&field(role[3])&&Number.isSafeInteger(role[4])&&role[4]>=0&&optional(role[5])&&['declared-assembly','unresolved'].includes(role[6])&&field(role[7])&&hash(role[8])&&hash(role[9])&&optionalHash(role[10])&&optionalHash(role[11])&&role.slice(12).every((value,index)=>index===3||index===4?scalar(value):optional(value));
 return false;
}
export function overlaySettingsId(workspaceId,key,role){
 try{if(!text(workspaceId,256)||!text(key,256)||!validRole(role,key))return null;const id=prefix+encodeURIComponent(JSON.stringify([workspaceId,key,role]));return bytes(id)<=8192?id:null;}catch{return null;}
}
export function parseOverlaySettingsId(id){
 if(parseOpaque(id))return parseOpaque(id);
 try{if(typeof id!=='string'||!id.startsWith(prefix)||bytes(id)>8192)return null;const value=JSON.parse(decodeURIComponent(id.slice(prefix.length)));return Array.isArray(value)&&value.length===3&&overlaySettingsId(...value)===id?{workspaceId:value[0],key:value[1],role:value[2]}:null;}catch{return null;}
}
function sourceRole(track){
 const evidence=evidenceSourceIdentity(track);if(evidence)return ['ucsc',evidence,track.sourceVersion??null];
 const context=track.importDataset?.context;
 if(context&&track.importDataset?.id){const role=['import',track.importDataset.id,context.schema,context.workspaceId,context.revision,context.assembly??null,context.coordinatePolicy,context.format,context.textHash,context.contigCatalogHash,context.baselineMinimumsHash??null,context.referenceBaselineHash??null,track.assembly??null,track.contig??track.chrom??null,track.source??null,track.sourceVersion??null,track.vcfDatasetIdentity??null,track.type??null];if(validRole(role,track.id,false))return role;}
 return ['legacy',track.id,track.source??null,track.assembly??track.genome??null,track.contig??track.chrom??null,track.sourceVersion??null,track.kind??null,track.type??null];
}
/** Shared metadata projection only; this is NOT an overlay/evidence authority. */
export function sourceSettingsIdentity(track){
 try{if(typeof track?.id!=='string'||!track.id)return null;const role=sourceRole(track);return validRole(role,track.id,false)?freezeMetadata(role):null;}catch{return null;}
}
function sourceLabel(role){
 if(role[0]==='ucsc'){const value=role[1];return `UCSC ${value.assembly} · ${value.hubUrl??'public catalog'} · ${value.catalogId} · ${value.sourceTrack} · sample ${value.sample??'unavailable'} · snapshot ${value.snapshotId??'unavailable'} · version ${role[2]??'unavailable'}`;}
 if(role[0]==='import')return `import ${role[1]} · origin ${role[3]} · ${role[5]??'assembly unresolved'} · ${role[13]??'contig unavailable'} · SHA ${role[8]}`;
 return `legacy source ${role[2]??'unavailable'} · assembly ${role[3]??'unavailable'} · version ${role[5]??'unavailable'}`;
}
/** Metadata only: never enumerate/copy/read features or scientific source data. */
export function overlaySettingsSnapshot(workspaceId,documentState){
 const tracks=new Map();for(const track of Array.isArray(documentState?.tracks)?documentState.tracks:[]){if(track&&typeof track.id==='string'){const rows=tracks.get(track.id)||[];rows.push(track);tracks.set(track.id,rows);}}
 const overlays=documentState?.overlays,rows=[];
 if(overlays&&typeof overlays==='object'&&!Array.isArray(overlays))for(const [key,enabled]of Object.entries(overlays)){
  const matches=tracks.get(key)||[],track=matches.length===1?matches[0]:null,category=Object.hasOwn(categories,key);let role,unavailableReason='';
  if(matches.length>1){role=['unresolved',key];unavailableReason='Multiple saved sources have this overlay ID; an exact source target is ambiguous.';}
  else if(track){try{const source=sourceRole(track);role=category?['category+source',key,source]:source;}catch{role=null;}}
  else role=[category?'category':'unresolved',key];
  const id=overlaySettingsId(workspaceId,key,role);
  const fullValid=text(workspaceId,256)&&text(key,256)&&validRole(role,key,false);
  if(!fullValid)unavailableReason=unavailableReason||'This overlay identity is malformed or exceeds the bounded exact-destination format.';
  if(typeof enabled!=='boolean')unavailableReason='The saved overlay visibility value is unavailable.';
  const safeRole=fullValid?freezeMetadata(role):null;
  const name=text(track?.label)?track.label:categories[key]||key;
  if(typeof track?.label==='string'&&track.label&&!text(track.label))unavailableReason=unavailableReason||'The saved source label exceeds the bounded exact-destination format.';
  const qualification=matches.length>1?'source ambiguous':!safeRole?'source identity unavailable':category?(track?`layer category and same-ID source · ${sourceLabel(safeRole[2])}`:'layer category'):track?sourceLabel(safeRole):'source unavailable';
  const displayQualification=qualification.length>512?qualification.slice(0,512)+'… (full source metadata retained)':qualification;
  rows.push(Object.freeze({key,name,enabled:typeof enabled==='boolean'?enabled:null,track,role:safeRole,id,label:`Overlay ${name} · ${key} · ${displayQualification}`,searchText:qualification,unavailableReason}));
 }
 const ordinals=sourceCommandOrdinals(rows.map(row=>JSON.stringify([row.key,row.role]))),presented=rows.map(row=>{const ordinal=ordinals.get(JSON.stringify([row.key,row.role])),sourceRole=row.role?.[0]==='category+source'?row.role[2]:row.role,qualifier=row.role?.[0]==='category'?'Layer category':row.role?.[0]==='unresolved'?`source unavailable · ${ordinal}`:sourceRole?.[0]==='import'&&sourceRole[6]==='unresolved'?`assembly unresolved · ${ordinal}`:ordinal,sourcePresentation=sourceCommandPresentation({qualifier,sourceId:row.key,name:row.name,identity:row.role});return Object.freeze({...row,label:`Overlay ${sourceCommandName(row.name)} · ${qualifier}`,sourcePresentation});});
 return Object.freeze({rows:Object.freeze(presented),membershipKey:JSON.stringify(rows.map(({key,enabled,role,id,label,unavailableReason})=>[key,enabled,role,id,label,unavailableReason]))});
}
export function currentOverlayTarget(id,claim){
 try{const parsed=parseOverlaySettingsId(id);if(!parsed||claim?.isCurrent?.()!==true||!parsed.opaque&&claim.workspaceId!==parsed.workspaceId)return null;const row=rowsForClaim(claim).find(row=>row.id===id);return row&&!row.unavailableReason?row:null;}catch{return null;}
}
// Private table identity belongs to ONE catalog object/incarnation. UUIDs only
// name entries: full source metadata equality and isCurrent remain mandatory.
// Creating a table grants no authority before the existing insertion admission.
export function bindOverlaySettingsHandles(claim,snapshot){
 if(!snapshot.rows.some(row=>!row.id&&!row.unavailableReason))return snapshot.rows;
 if(handles.has(claim))throw new Error('Overlay handles already belong to this catalog.');
 if(handleScope===Number.MAX_SAFE_INTEGER)throw new Error('Overlay handle scope exhausted.');
 const nonce=globalThis.crypto.randomUUID()+':'+(++handleScope),ids=new Map();let index=0;
 const rows=Object.freeze(snapshot.rows.map(row=>{if(row.id||row.unavailableReason)return row;const id=opaquePrefix+nonce+':'+index++;ids.set(JSON.stringify([row.key,row.role]),id);return Object.freeze({...row,id});}));
 handles.set(claim,{membershipKey:snapshot.membershipKey,ids});return rows;
}
function rowsForClaim(claim){
 const snapshot=overlaySettingsSnapshot(claim.workspaceId,claim.state),table=handles.get(claim);
 if(!table)return snapshot.rows;
 if(table.membershipKey!==snapshot.membershipKey)return [];
 return snapshot.rows.map(row=>{const id=row.id||table.ids.get(JSON.stringify([row.key,row.role]));return id?{...row,id}:row;});
}
function currentRows(claim){try{return claim?.isCurrent?.()===true?rowsForClaim(claim):[];}catch{return [];}}
function descriptor(row,base){return Object.freeze({...base,id:row.id,label:row.label,sourcePresentation:row.sourcePresentation,checked:row.enabled,path:'Settings > Overlay visibility',keywords:Object.freeze([...(base?.keywords||[]),'settings','overlay','visibility',row.key,row.name]),focusTarget:row.id,destination:row.id,dynamicUnavailableReason:row.unavailableReason,scope:'Current saved overlay identity; source availability is not data completeness',persistence:'Arrival is presentation only; explicit original overlay action changes saved visibility'});}
export function resolveOverlaySetting(id,claim,base){const row=currentRows(claim).find(row=>row.id===id);return row?descriptor(row,base):null;}
export function searchOverlaySettings(query,claim,base,limit=40){
 const words=String(query).slice(0,256).toLocaleLowerCase().trim().split(/\s+/).filter(Boolean),rows=[];let matching=0;
 if(words.length)for(const row of currentRows(claim)){const haystack=[row.label,row.name,row.key,row.searchText||'',JSON.stringify(row.role),base?.path||'',...(base?.keywords||[]),'settings','overlay','visibility'].join(' ').toLocaleLowerCase();if(!row.id||!words.every(word=>haystack.includes(word)))continue;matching++;if(rows.length<limit)rows.push(descriptor(row,base));}
 return {rows,matching,shown:rows.length};
}
export function overlayReceiptEpoch(work,historyIndex){
 const end=historyIndex??work?.revision,events=work?.events;if(!Number.isInteger(end)||end<0||!Array.isArray(events)||events.length<end)return null;
 for(let index=end-1;index>=0;index--){const event=events[index];if(!event||typeof event.id!=='string')return null;if(['track','removeTrack','overlay','edit','batch','load','restore'].includes(event.type))return event.id;}return '';
}
