import {initialLayoutPreferences,layoutNames} from './layout-preferences.js';
export const workspaceLayoutSchema='biolens-workspace-layout/2';
export function workspaceLayoutKey(actorId,workspaceId){return typeof actorId==='string'&&actorId.length>0&&typeof workspaceId==='string'&&workspaceId.length>0?`biolens:layout:v2:${encodeURIComponent(actorId)}:${encodeURIComponent(workspaceId)}`:null;}
export function workspaceLayoutRecord(actorId,workspaceId,preferences,legacyChoice='pending'){return {...preferences,schema:workspaceLayoutSchema,actorId,workspaceId,legacyChoice};}
export function readWorkspaceLayout({actorId,workspaceId,legacyView,newSession=false,storage=globalThis.localStorage}){
 const key=workspaceLayoutKey(actorId,workspaceId);if(!key)return null;
 const original=storage.getItem(key);
 const parse=raw=>{try{const value=JSON.parse(raw);return value&&typeof value==='object'&&!Array.isArray(value)?value:null;}catch{return null;}};
 const saved=parse(original),owned=saved?.schema===workspaceLayoutSchema&&saved.actorId===actorId&&saved.workspaceId===workspaceId;
 const legacyChoice=owned&&['pending','copied','kept'].includes(saved.legacyChoice)?saved.legacyChoice:'pending';
 const legacyRaw=!owned||legacyChoice==='pending'?storage.getItem(`biolens:layout:${actorId}`):null,legacy=parse(legacyRaw);
 // Actor-owned old bytes have no workspace binding. Only the global layout
 // choice is retained automatically; dimensions/windows/focus need explicit copy.
 const initial=owned?saved:{layout:layoutNames.includes(legacy?.layout)?legacy.layout:undefined};
 return {key,blocked:original!==null&&!owned,legacyRaw,legacy:legacy&&legacy.arrangements&&typeof legacy.arrangements==='object'&&!Array.isArray(legacy.arrangements)?legacy:null,legacyChoice,preferences:initialLayoutPreferences(initial,!newSession,owned?legacyView:{},{hasSavedPreferences:owned})};
}
