import {patchLosslessJSONPath,removeLosslessJSONObjectField} from './lossless-json-path.js';
/** Existing codon binding alone supplies these derived interpretation fields. */
export function patchCodonDerivedContext(text,changes){
 for(const [key,value]of Object.entries(changes)){
  if(!['sequence','protein','codonSourceContext','geneticCode'].includes(key))throw Error('Unsupported derived codon context field.');
  text=value===undefined?removeLosslessJSONObjectField(text,key):patchLosslessJSONPath(text,[key],value);
 }
 return text;
}
