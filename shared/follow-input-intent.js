import {keyboardTextOwnsEvent} from './keyboard-ownership.js';

// Capture runs before native canvas/track handlers: relinquish remote control
// before a genomic wheel gesture, not merely because another panel scrolls.
export function followInputTakesControl(event){
  const target=event.target;
  if(target?.closest?.('[data-follow-command], [data-follow-presentation]'))return false;
  if(event.type==='wheel')return !!target?.closest?.('canvas, .track-scroll');
  if(event.type==='keydown'){
    if(['Shift','Control','Alt','Meta','Tab','Escape'].includes(event.key))return false;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k')return false;
    if(!keyboardTextOwnsEvent(target)&&['F3','n','N'].includes(event.key))return false;
  }
  return true;
}
