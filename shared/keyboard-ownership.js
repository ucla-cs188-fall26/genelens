// A focused UI control owns ordinary keys and its activation/navigation keys.
// Genome shortcuts remain available on the viewport/canvas and neutral chrome.
// Do not use [tabindex] here: the conventional/3D viewports are focusable too.
export const KEYBOARD_CONTROL_SELECTOR='input,textarea,select,button,a[href],summary,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="slider"],[role="spinbutton"],[role="textbox"],[role="combobox"],[role="listbox"],[role="option"],[role="checkbox"],[role="radio"],[role="treeitem"],.exact-tools,.tutorial-window';
export function keyboardTextOwnsEvent(target){return !!target?.isContentEditable||!!target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])');}
export function keyboardControlOwnsEvent(target){return !!target?.isContentEditable||!!target?.closest?.(KEYBOARD_CONTROL_SELECTOR);}
