// Browsing a reference region never creates anything. Pressing a DNA key or
// Delete over one is the first sign the person means to edit it, and that is
// what opens the region — so nothing is written until an edit is intended.
const BASE_KEY=/^[acgtunACGTUN]$/,REMOVAL=new Set(['Backspace','Delete']);

/** True when this keystroke means "I want to edit the region I am looking at".
 * Mirrors sceneOwnsTypingEvent's guards so held modifiers, composition and
 * form controls are never read as edit intent. */
export function referenceEditIntent(event,{browsingReference,canOpen}={}){
  if(!browsingReference||!canOpen||!event)return null;
  if(event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing)return null;
  if(event.keyCode===229||event.nativeEvent?.keyCode===229)return null;
  if(event.ctrlKey||event.metaKey||event.altKey)return null;
  const target=event.target;
  if(target&&target!==event.currentTarget&&target.tagName!=='CANVAS')return null;
  if(BASE_KEY.test(event.key))return {kind:'insert',key:event.key.toUpperCase()};
  if(REMOVAL.has(event.key))return {kind:'remove',key:event.key};
  return null;
}

/** What to tell someone after their keystroke opened the region. The typed
 * base is deliberately not applied: there is no selection to apply it to yet,
 * and silently dropping it without saying so would be worse. */
export function referenceEditNotice(intent){
  if(!intent)return null;
  return intent.kind==='insert'
    ? `Opening this region so you can edit it. Your "${intent.key}" was not inserted — select the bases you want to change, then type.`
    : 'Opening this region so you can edit it. Select the bases you want to remove, then press Delete.';
}
