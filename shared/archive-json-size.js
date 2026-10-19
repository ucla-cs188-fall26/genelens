/** Exact UTF-8 cost of JSON text, without allocating an encoded byte array for
 * every primitive and object key during logical expansion preflights. The input
 * to this helper is JSON.stringify output (including escaped lone surrogates).
 * A surrogate pair contributes four bytes, not six. */
export function jsonUtf8Size(value){
 const text=JSON.stringify(value);
 let bytes=text.length;
 for(let index=0;index<text.length;index++){
  const code=text.charCodeAt(index);
  if(code<0x80)continue;
  if(code<0x800){bytes++;continue;}
  if(code>=0xd800&&code<=0xdbff&&index+1<text.length){
   const next=text.charCodeAt(index+1);
   if(next>=0xdc00&&next<=0xdfff){bytes+=2;index++;continue;}
  }
  bytes+=2;
 }
 return bytes;
}
