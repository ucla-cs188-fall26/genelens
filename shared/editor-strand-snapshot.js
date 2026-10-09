import {reverseComplement} from './model.js';

/** Capture canonical strings once per edit. Recovery, queued save and analysis
 * must all use this same snapshot even if another acknowledgment arrives. */
export function canonicalEditorEditSequences({expected,next,authoritative,displayedAuthoritative,reverse},convert=reverseComplement){
  if(!reverse)return {expected,next};
  return {expected:expected===displayedAuthoritative?authoritative:convert(expected),next:convert(next)};
}
