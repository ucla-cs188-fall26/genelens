export const IMPORT_DISPLAY_CHARACTERS=65_536;
/** Presentation only. The authoritative source remains the caller's full text. */
export function importSourcePresentation(text){
 const bounded=text.length>IMPORT_DISPLAY_CHARACTERS;
 let end=Math.min(text.length,IMPORT_DISPLAY_CHARACTERS);
 if(bounded&&end>0&&/[\uD800-\uDBFF]/.test(text[end-1])&&/[\uDC00-\uDFFF]/.test(text[end]))end--;
 return {bounded,displayText:bounded?text.slice(0,end):text,characters:text.length,bytes:new TextEncoder().encode(text).length};
}
