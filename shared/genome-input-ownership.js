import {keyboardControlOwnsEvent,KEYBOARD_CONTROL_SELECTOR} from './keyboard-ownership.js';

// An embedded surface retains native input even at its scroll boundary. New
// floating surfaces may declare ownership without coupling navigation to CSS.
export const GENOME_INPUT_SURFACE_SELECTOR='.scene-sequence-lens,[role="dialog"],[role="menu"],[role="tooltip"],[data-genome-input-owner],.viewport-context-menu,.molecule-tooltip,.note-editor';
export function genomeControlOwnsInput(event,boundary=null){
 const targets=[event?.target,...(typeof event?.composedPath==='function'?event.composedPath():[])];
 return targets.some(target=>{if(!boundary||typeof boundary.contains!=='function')return keyboardControlOwnsEvent(target)||!!target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR);const match=target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR+','+KEYBOARD_CONTROL_SELECTOR);return !!match&&(match===boundary||boundary.contains(match));});
}

// Buttons and floating labels only take clicks, and they drift under a resting
// cursor during a zoom. Declared surfaces and value controls keep the wheel.
const WHEEL_CONTROL_SELECTOR='input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="slider"],[role="spinbutton"],[role="textbox"],[role="combobox"],[role="listbox"],.exact-tools,.tutorial-window';
export function genomeWheelOwnedByControl(event){
 const target=event?.target;
 return !!target?.isContentEditable||!!target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR+','+WHEEL_CONTROL_SELECTOR);
}
