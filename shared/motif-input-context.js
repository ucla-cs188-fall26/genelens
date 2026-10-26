import {patchLosslessJSONPath} from './lossless-json-path.js';
/** The existing motif source binding derives only its search sequence. */
export function patchMotifDerivedContext(text,changes){
 for(const [key,value]of Object.entries(changes)){
  if(key!=='sequence'||typeof value!=='string')throw Error('Unsupported derived motif context field.');
  text=patchLosslessJSONPath(text,[key],value);
 }
 return text;
}
