/** Keyboard platform convention only; never infers wheel hardware or grants authority. */
export const isAppleKeyboardPlatform=platform=>/^(Mac|iPhone|iPad|iPod)/i.test(typeof platform==='string'?platform:'');
export function primaryShortcutModifier(event,platform=globalThis.navigator?.platform??''){
 return !event.altKey&&(isAppleKeyboardPlatform(platform)?event.metaKey===true&&!event.ctrlKey:event.ctrlKey===true&&!event.metaKey);
}
