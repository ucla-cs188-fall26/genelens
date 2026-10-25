export const ORIGINAL_METADATA_PREVIEW_LIMIT=80;

/** Display only known primitives. Never coerce objects or eager-stringify bigint. */
export function originalMetadataPreview(value){
 if(typeof value==='string'){
  let end=Math.min(value.length,ORIGINAL_METADATA_PREVIEW_LIMIT);
  if(end>0&&end<value.length){const before=value.charCodeAt(end-1),after=value.charCodeAt(end);if(before>=0xD800&&before<=0xDBFF&&after>=0xDC00&&after<=0xDFFF)end--;}
  return {text:value.length?value.slice(0,end):'""',empty:value.length===0,truncated:end<value.length};
 }
 if(value===null)return {text:'null'};
 if(value===undefined)return {text:'undefined'};
 if(typeof value==='boolean')return {text:value?'true':'false'};
 if(typeof value==='number')return {text:Object.is(value,-0)?'-0':String(value)};
 return null;
}
