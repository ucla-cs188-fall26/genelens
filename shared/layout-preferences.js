import {arrangementShelf,defaultShelfPins,normalizeShelfPins} from './arrangement-shelf.js';
export const layoutNames = ['studio', 'immersive'];
export function cardPlacementKey(workspace,record,location={}){const anchor=record?.anchor;return JSON.stringify([workspace||'',anchor?.domain||record?.coordinateDomain||'reference',anchor?.assembly||record?.genome||location.genome||'',anchor?.contig||record?.chrom||location.chrom||'',record?.source?.id||record?.source||'',record?.track||'',record?.id||record?.name||record?.kind||'',anchor?.start??record?.start??null,anchor?.end??record?.end??null]);}
export const WINDOW_SIZE_KEYS=Object.freeze(['automatic-context','scene-collection','tools','history','sequence-editor','properties','sequence-lens','genomic-context']);
export function validWindowSizeKey(key){return WINDOW_SIZE_KEYS.includes(key)||typeof key==='string'&&/^dialog:[a-z0-9-]{1,48}$/.test(key);}
export function normalizeWindowSizes(sizes={}){
 if(!sizes||typeof sizes!=='object'||Array.isArray(sizes))return {};
 return Object.fromEntries(Object.entries(sizes).filter(([key])=>validWindowSizeKey(key)).slice(0,32).flatMap(([key,size])=>{
  if(!size||typeof size!=='object'||Array.isArray(size))return [];
  const width=Number.isFinite(size.width)?Math.round(Math.max(key==='tools'?320:key==='properties'?240:160,Math.min(key==='tools'?1000:key==='properties'?600:1600,size.width))):undefined;
  const height=Number.isFinite(size.height)?Math.round(Math.max(80,Math.min(1600,size.height))):undefined;
  return width===undefined&&height===undefined?[]:[[key,{...(width!==undefined?{width}:{}),...(height!==undefined?{height}:{})}]];
 }));
}
export const presentationKeys = ['dockOpen', 'tracksOpen', 'dockHeight', 'pinnedCards', 'theme', 'reducedMotion', 'propertiesOpen', 'menuOpen','panelWidths','windowSizes','cardPositions','shelfOrder','shelfPins','shelfDensity','lastFocus','coordinateConvention'];
export function normalizeArrangement(patch={}){
  const result={...patch};
  if('coordinateConvention'in patch)result.coordinateConvention=patch.coordinateConvention==='internal'?'internal':'human';
  if('tracksOpen'in patch)result.tracksOpen=patch.tracksOpen===true;
  if('panelWidths'in patch)result.panelWidths=Object.fromEntries(Object.entries(patch.panelWidths||{}).filter(([key,value])=>['inspector','tools'].includes(key)&&Number.isFinite(value)).map(([key,value])=>[key,Math.max(key==='inspector'?240:320,Math.min(key==='inspector'?600:1000,value))]));
  if('windowSizes'in patch){
    result.windowSizes=normalizeWindowSizes(patch.windowSizes);
    for(const [legacy,key] of [['inspector','properties'],['tools','tools']]){
      if(result.windowSizes[key]?.width!==undefined)result.panelWidths={...result.panelWidths,[legacy]:result.windowSizes[key].width};
    }
  }
  if('cardPositions'in patch)result.cardPositions=Object.fromEntries(Object.entries(patch.cardPositions||{}).slice(0,100).filter(([,position])=>Number.isFinite(position?.x)&&Number.isFinite(position?.y)).map(([key,position])=>[key,{x:Math.max(0,Math.min(1,position.x)),y:Math.max(0,Math.min(1,position.y))}]));
  if('shelfOrder'in patch)result.shelfOrder=[...new Set((Array.isArray(patch.shelfOrder)?patch.shelfOrder:[]).filter(key=>typeof key==='string'&&key.length<100))].slice(0,100);
  if('shelfDensity'in patch)result.shelfDensity=patch.shelfDensity==='compact'?'compact':'comfortable';
  if('shelfPins'in patch)result.shelfPins=normalizeShelfPins(patch.shelfPins);
  if('lastFocus'in patch)result.lastFocus=patch.lastFocus&&['id','label'].includes(patch.lastFocus.kind)&&typeof patch.lastFocus.value==='string'&&patch.lastFocus.value.length<=200?{kind:patch.lastFocus.kind,value:patch.lastFocus.value}:null;
  return result;
}
export function mergeArrangement(previous={},patch={}){
 const normalized=normalizeArrangement(patch);
 if('panelWidths'in patch&&!('windowSizes'in patch)){
  normalized.windowSizes={...previous.windowSizes};
  for(const [legacy,key] of [['inspector','properties'],['tools','tools']])if(normalized.panelWidths?.[legacy]!==undefined)normalized.windowSizes[key]={...previous.windowSizes?.[key],width:normalized.panelWidths[legacy]};
 }
 if('panelWidths'in normalized)normalized.panelWidths={...previous.panelWidths,...normalized.panelWidths};
 return {...previous,...normalized};
}
export function placedCard(position,bounds,width,height){
  const availableX=Math.max(0,bounds.right-bounds.left-width),availableY=Math.max(0,bounds.bottom-bounds.top-height);
  return {left:bounds.left+Math.max(0,Math.min(1,position.x))*availableX,top:bounds.top+Math.max(0,Math.min(1,position.y))*availableY,width,height,occluded:false,manual:true};
}
export function normalizedCardPosition(left,top,bounds,width,height){return {x:Math.max(0,Math.min(1,(left-bounds.left)/Math.max(1,bounds.right-bounds.left-width))),y:Math.max(0,Math.min(1,(top-bounds.top)/Math.max(1,bounds.bottom-bounds.top-height)))};}
export function mayRestoreLayoutFocus({composing=false,activeTag='',contentEditable=false,targetVisible=false}){return !composing&&!contentEditable&&!['INPUT','TEXTAREA','SELECT'].includes(activeTag)&&targetVisible;}
export function releaseLayoutPointer(pointers,event,lastButtons=0) {
  if(event.type==='pointercancel'&&event.biolensControlCleanup===true)return false;
  if(event.type==='pointermove'&&event.buttons!==0)return false;
  // Scene controls can recapture after a secondary-button release. Lost capture
  // with a held button is not the end of the owning gesture.
  if(event.type==='lostpointercapture'&&(event.buttons||lastButtons)||event.type==='pointerup'&&event.buttons)return false;
  pointers.delete(event.pointerId);return true;
}
export function dockVisibility(presentation={}, {graphicsLost=false,keepDraftDock=false}={}){
 const editorOpen=!!presentation.dockOpen||graphicsLost||keepDraftDock,tracksVisible=!!presentation.tracksOpen||graphicsLost;
 return {editorOpen,tracksVisible,containerOpen:editorOpen||tracksVisible};
}
export function initialLayoutPreferences(saved, existingUser = true, legacyView = {}, {hasSavedPreferences=saved!=null}={}) {
  const layout = layoutNames.includes(saved?.layout) ? saved.layout : existingUser ? 'studio' : 'immersive';
  return { layout, arrangements: Object.fromEntries(layoutNames.map(name => [name, {
    dockOpen: false, tracksOpen: false, dockHeight: 28, pinnedCards: [], propertiesOpen: false, menuOpen: false,panelWidths:{},windowSizes:{},cardPositions:{},shelfOrder:[],shelfDensity:'comfortable',lastFocus:null,coordinateConvention:'human',
    ...migrateArrangement(saved?.arrangements?.[name] || {},legacyView),
    shelfPins:hasSavedPreferences
      ? Object.hasOwn(saved?.arrangements?.[name]||{},'shelfPins')
        ? normalizeShelfPins(saved.arrangements[name].shelfPins)
        : name==='studio'?arrangementShelf.map(row=>row.id):[]
      : defaultShelfPins(name),
  }])) };
}
function migrateArrangement(arrangement,legacyView){
 // The legacy default sequence2d=true never meant an opened panel. Preserve
 // tracks only for an explicitly opened old arrangement, never open one by it.
 const normalized=normalizeArrangement(arrangement);
 if(!('tracksOpen'in arrangement))normalized.tracksOpen=arrangement.dockOpen===true&&legacyView.sequence2d===true;
 if('windowSizes'in arrangement)return normalized;
 const windowSizes={};for(const [legacy,key] of [['inspector','properties'],['tools','tools']])if(normalized.panelWidths?.[legacy]!==undefined)windowSizes[key]={width:normalized.panelWidths[legacy]};
 return {...normalized,windowSizes};
}
export function splitPresentation(patch) {
  return [Object.fromEntries(Object.entries(patch).filter(([key]) => presentationKeys.includes(key))),
    Object.fromEntries(Object.entries(patch).filter(([key]) => !presentationKeys.includes(key)))];
}
export function readLocal(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
