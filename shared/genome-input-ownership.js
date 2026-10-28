import {keyboardControlOwnsEvent,KEYBOARD_CONTROL_SELECTOR} from './keyboard-ownership.js';

// An embedded surface retains native input even at its scroll boundary. New
// floating surfaces may declare ownership without coupling navigation to CSS.
export const GENOME_INPUT_SURFACE_SELECTOR='.scene-sequence-lens,[role="dialog"],[role="menu"],[role="tooltip"],[data-genome-input-owner],.viewport-context-menu,.molecule-tooltip,.note-editor';
export function genomeControlOwnsInput(event,boundary=null){
 const targets=[event?.target,...(typeof event?.composedPath==='function'?event.composedPath():[])];
 return targets.some(target=>{if(!boundary||typeof boundary.contains!=='function')return keyboardControlOwnsEvent(target)||!!target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR);const match=target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR+','+KEYBOARD_CONTROL_SELECTOR);return !!match&&(match===boundary||boundary.contains(match));});
}
