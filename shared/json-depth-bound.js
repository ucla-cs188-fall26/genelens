/** Bound JSON container nesting without parsing or walking string payloads.
 * This is a depth check, not JSON validation; callers still parse/validate data.
 * Scanning structural tokens skips long DNA/string runs in the native regexp
 * engine. Escapes consume the following character only while inside a string.
 */
export function checkJSONDepth(raw,maximumDepth) {
  let depth=0,quoted=false;
  const tokens=/[{}\[\]"\\]/g;
  let token;
  while((token=tokens.exec(raw))!==null){
    const character=token[0];
    if(quoted){
      if(character==='\\')tokens.lastIndex++;
      else if(character==='"')quoted=false;
    }else if(character==='"')quoted=true;
    else if(character==='{'||character==='['){
      if(++depth>maximumDepth)throw new Error('Draft JSON exceeds its nesting bound.');
    }else if(character==='}'||character===']')depth--;
  }
}
