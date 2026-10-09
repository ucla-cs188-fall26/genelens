export const layoutNames = ['studio', 'immersive'];
export function cardPlacementKey(workspace,record,location={}){const anchor=record?.anchor;return JSON.stringify([workspace||'',anchor?.domain||record?.coordinateDomain||'reference',anchor?.assembly||record?.genome||location.genome||'',anchor?.contig||record?.chrom||location.chrom||'',record?.source?.id||record?.source||'',record?.track||'',record?.id||record?.name||record?.kind||'',anchor?.start??record?.start??null,anchor?.end??record?.end??null]);}
export const presentationKeys = ['dockOpen', 'dockHeight', 'pinnedCards', 'theme', 'reducedMotion', 'propertiesOpen', 'menuOpen','panelWidths','cardPositions','shelfOrder','shelfDensity','lastFocus'];
export function normalizeArrangement(patch={}){
  const result={...patch};
  if('panelWidths'in patch)result.panelWidths=Object.fromEntries(Object.entries(patch.panelWidths||{}).filter(([key,value])=>['inspector','tools'].includes(key)&&Number.isFinite(value)).map(([key,value])=>[key,Math.max(key==='inspector'?240:320,Math.min(key==='inspector'?600:1000,value))]));
  if('cardPositions'in patch)result.cardPositions=Object.fromEntries(Object.entries(patch.cardPositions||{}).slice(0,100).filter(([,position])=>Number.isFinite(position?.x)&&Number.isFinite(position?.y)).map(([key,position])=>[key,{x:Math.max(0,Math.min(1,position.x)),y:Math.max(0,Math.min(1,position.y))}]));
  if('shelfOrder'in patch)result.shelfOrder=[...new Set((Array.isArray(patch.shelfOrder)?patch.shelfOrder:[]).filter(key=>typeof key==='string'&&key.length<100))].slice(0,100);
  if('shelfDensity'in patch)result.shelfDensity=patch.shelfDensity==='compact'?'compact':'comfortable';
  if('lastFocus'in patch)result.lastFocus=patch.lastFocus&&['id','label'].includes(patch.lastFocus.kind)&&typeof patch.lastFocus.value==='string'&&patch.lastFocus.value.length<=200?{kind:patch.lastFocus.kind,value:patch.lastFocus.value}:null;
  return result;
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
export function initialLayoutPreferences(saved, existingUser = true) {
  const layout = layoutNames.includes(saved?.layout) ? saved.layout : existingUser ? 'studio' : 'immersive';
  return { layout, arrangements: Object.fromEntries(layoutNames.map(name => [name, {
    dockOpen: false, dockHeight: 28, pinnedCards: [], propertiesOpen: false, menuOpen: false,panelWidths:{},cardPositions:{},shelfOrder:[],shelfDensity:'comfortable',lastFocus:null,
    ...normalizeArrangement(saved?.arrangements?.[name] || {}),
  }])) };
}
export function splitPresentation(patch) {
  return [Object.fromEntries(Object.entries(patch).filter(([key]) => presentationKeys.includes(key))),
    Object.fromEntries(Object.entries(patch).filter(([key]) => !presentationKeys.includes(key)))];
}
export function readLocal(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
