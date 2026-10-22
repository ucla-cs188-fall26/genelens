import {keyboardControlOwnsEvent} from './keyboard-ownership.js';

// An embedded surface retains native input even at its scroll boundary. New
// floating surfaces may declare ownership without coupling navigation to CSS.
export const GENOME_INPUT_SURFACE_SELECTOR='.scene-sequence-lens,[role="dialog"],[role="menu"],[role="tooltip"],[data-genome-input-owner],.viewport-context-menu,.molecule-tooltip,.note-editor';
export function genomeControlOwnsInput(event){
 const targets=[event?.target,...(typeof event?.composedPath==='function'?event.composedPath():[])];
 return targets.some(target=>keyboardControlOwnsEvent(target)||!!target?.closest?.(GENOME_INPUT_SURFACE_SELECTOR));
}
