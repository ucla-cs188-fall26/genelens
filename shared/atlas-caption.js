import {framingGestureLabel} from './platform-shortcuts.js';
/** Same declared atlas meaning for spatial caption and compact controls. */
export function atlasCaption(state,{candidates,primary,displayed}){
 return [state.genome==='custom'?'Working construct atlas · local project coordinates, not a reference chromosome':'Reference chromosome atlas · lengths scaled to bp · not physical folding',
 'Side markers: observed gene coverage summaries · exact bands: gene spans',
 `${displayed.length} of ${candidates.length} ${state.genome==='custom'?'working constructs':'reference sequences'} shown${primary.length&&primary.length<candidates.length?' · underscore-named sequences omitted':''} · Click to inspect · ${framingGestureLabel()} to open`];
}
