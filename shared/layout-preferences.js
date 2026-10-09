export const layoutNames = ['studio', 'immersive'];
export const presentationKeys = ['dockOpen', 'dockHeight', 'pinnedCards', 'theme', 'reducedMotion', 'propertiesOpen', 'menuOpen'];
export function releaseLayoutPointer(pointers,event,lastButtons=0) {
  // Scene controls can recapture after a secondary-button release. Lost capture
  // with a held button is not the end of the owning gesture.
  if(event.type==='lostpointercapture'&&(event.buttons||lastButtons)||event.type==='pointerup'&&event.buttons)return false;
  pointers.delete(event.pointerId);return true;
}
export function initialLayoutPreferences(saved, existingUser = true) {
  const layout = layoutNames.includes(saved?.layout) ? saved.layout : existingUser ? 'studio' : 'immersive';
  return { layout, arrangements: Object.fromEntries(layoutNames.map(name => [name, {
    dockOpen: false, dockHeight: 28, pinnedCards: [], propertiesOpen: false, menuOpen: false,
    ...(saved?.arrangements?.[name] || {}),
  }])) };
}
export function splitPresentation(patch) {
  return [Object.fromEntries(Object.entries(patch).filter(([key]) => presentationKeys.includes(key))),
    Object.fromEntries(Object.entries(patch).filter(([key]) => !presentationKeys.includes(key)))];
}
export function readLocal(key, fallback = null) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
