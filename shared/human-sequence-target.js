import {coordinateBoundaryDescription} from './advanced-coordinate-draft.js';
/** The one human display conversion. Original native values are never changed. */
export function humanSequenceTarget(start,end,{offset=0}={}){
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||!Number.isSafeInteger(offset)||end<start)return null;
 const start0=start+offset,end0=end+offset;if(!Number.isSafeInteger(start0)||!Number.isSafeInteger(end0)||start0<0||end0<start0)return null;
 if(start0===end0&&!Number.isSafeInteger(start0+1))return null;
 if(start0===end0)return Object.freeze({kind:'boundary',start0,end0,label:`boundary ${coordinateBoundaryDescription(start0)}`});
 const firstBase=start0+1,lastBase=end0;return Object.freeze({kind:end0===start0+1?'base':'interval',start0,end0,firstBase,lastBase,label:firstBase===lastBase?`base ${firstBase}`:`bases ${firstBase}\u2013${lastBase}`});
}
