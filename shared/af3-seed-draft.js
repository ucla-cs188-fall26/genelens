/** Existing AF3 seed semantics, with raw legacy numeric text retained literally.
 * Blank, nonfinite, fractional and out-of-range values are never committed. */
export const isAF3SeedDraftValue=value=>typeof value==='number'||typeof value==='string';
export function validAF3SeedDraft(value){
 if(typeof value!=='number'&&typeof value!=='string')return false;
 if(typeof value==='string'&&(value.trim()===''||!/^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(value)))return false;
 const number=Number(value);return Number.isSafeInteger(number)&&number>=0&&number<=2147483647;
}
