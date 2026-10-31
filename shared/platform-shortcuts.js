/** Keyboard platform convention only; never infers wheel hardware or grants authority. */
export const isAppleKeyboardPlatform=platform=>/^(Mac|iPhone|iPad|iPod)/i.test(typeof platform==='string'?platform:'');
export function primaryShortcutModifier(event,platform=globalThis.navigator?.platform??''){
 return !event.altKey&&(isAppleKeyboardPlatform(platform)?event.metaKey===true&&!event.ctrlKey:event.ctrlKey===true&&!event.metaKey);
}

/** Pointer convention only; does not grant command, source or projection ownership. */
export function secondaryPointerActivation(event,platform=globalThis.navigator?.platform??''){
 return event?.button===2||isAppleKeyboardPlatform(platform)&&event?.ctrlKey===true;
}
export function framingActivation(event,platform=globalThis.navigator?.platform??''){
 return !!event&&!secondaryPointerActivation(event,platform)&&primaryShortcutModifier(event,platform);
}
export const framingGestureLabel=(platform=globalThis.navigator?.platform??'')=>isAppleKeyboardPlatform(platform)?'Command-click':'Ctrl-click';
export const undoShortcutLabel=(redo=false,platform=globalThis.navigator?.platform??'')=>`${isAppleKeyboardPlatform(platform)?'Command':'Ctrl'}${redo?' Shift':''} Z`;
export const commandSearchShortcutLabel=(platform=globalThis.navigator?.platform??'')=>`${isAppleKeyboardPlatform(platform)?'Command':'Ctrl'} K`;
