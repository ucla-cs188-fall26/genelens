import {readLosslessJSONObject} from './lossless-json-object.js';
import {patchLosslessJSONPath} from './lossless-json-path.js';
import {NAVIGATION_PROFILES,NAVIGATION_DIRECTIONS} from './navigation-wheel.js';
const unknown=Symbol('unsupported navigation choice');
/** Read only the two declared preferences; retain all original other bytes. */
export function readNavigationPreferenceRecord(text='{}'){
 const object=readLosslessJSONObject(text),known={};for(const key of ['profile','direction']){const matches=object.entries.filter(entry=>entry.key===key);known[key]=matches.length===0?undefined:matches.length!==1||typeof object.model[key]!=='string'?unknown:object.model[key];}return {text,known,explicit:{}};
}
export function patchNavigationPreferenceText(text,patch){for(const[key,value]of Object.entries(patch)){const options=key==='profile'?NAVIGATION_PROFILES:key==='direction'?NAVIGATION_DIRECTIONS:null;if(!options?.some(([id])=>id===value))throw Error('Unsupported navigation choice.');text=patchLosslessJSONPath(text,[key],value);}return text;}
