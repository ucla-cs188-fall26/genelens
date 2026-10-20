import {keyboardTextOwnsEvent,keyboardControlOwnsEvent} from './keyboard-ownership.js';

const GENOMIC_SURFACE='canvas, .track-scroll svg, textarea[aria-label="Edit DNA bases directly"]';
const GENOMIC_VIEW_KEYS=new Set(['center','span','camera','rotation','sceneLevel','geneView','strand']);

// App's local command boundary only; never wrap socket acceptance, resume,
// analysis publication or generic document transport with this adapter.
export function bindFollowLocalCommands(commands,names,stop){
  return Object.fromEntries(Object.entries(commands).map(([name,command])=>[name,
    names.includes(name)?(...args)=>{stop();return command(...args);}:command]));
}
export function followViewPatchTakesControl(patch){
  return !!patch&&Object.keys(patch).some(key=>GENOMIC_VIEW_KEYS.has(key));
}

// Capture runs before native canvas/track handlers: relinquish remote control
// before a genomic wheel gesture, not merely because another panel scrolls.
export function followInputTakesControl(event){
  const target=event.target;
  if(target?.closest?.('[data-follow-command], [data-follow-presentation]'))return false;
  if(event.type==='wheel')return !!target?.closest?.('canvas, .track-scroll');
  if(event.type==='pointerdown')return !!target?.closest?.(GENOMIC_SURFACE);
  if(['beforeinput','paste','compositionstart'].includes(event.type))return keyboardTextOwnsEvent(target);
  if(event.type==='keydown'){
    if(['Shift','Control','Alt','Meta','Tab','Escape'].includes(event.key))return false;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k')return false;
    if(!keyboardTextOwnsEvent(target)&&['F3','n','N'].includes(event.key))return false;
    if(keyboardTextOwnsEvent(target))return true;
    // Buttons, sliders and menu controls own their keys. Their semantic command
    // interrupts follow if and only if activation actually takes local control.
    if(keyboardControlOwnsEvent(target))return false;
    return !!target?.closest?.(GENOMIC_SURFACE)||['Home','f','F'].includes(event.key);
  }
  return false;
}
