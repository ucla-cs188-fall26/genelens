export const ORIGINAL_METADATA_CHUNK_LIMIT=2048;
const stride=ORIGINAL_METADATA_CHUNK_LIMIT-1;
const high=code=>code>=0xD800&&code<=0xDBFF,low=code=>code>=0xDC00&&code<=0xDFFF;
// One backward adjustment at each shared edge avoids splitting a supplied pair.
// Stride2047 leaves room for at most2048 original UTF-16 code units per chunk.
export function originalMetadataChunk(text,page=0){
 if(typeof text!=='string'||!Number.isSafeInteger(page)||page<0)throw TypeError('Original string and nonnegative integer chunk page required.');
 const pages=Math.max(1,Math.ceil(text.length/stride)),current=Math.min(page,pages-1);
 const edge=index=>{const offset=Math.min(text.length,index*stride);return offset>0&&offset<text.length&&high(text.charCodeAt(offset-1))&&low(text.charCodeAt(offset))?offset-1:offset;};
 const start=edge(current),end=edge(current+1);
 return {value:text.slice(start,end),start,end,page:current,pages,length:text.length};
}
