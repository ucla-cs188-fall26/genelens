const whitespace=char=>char===' '||char==='\t'||char==='\r'||char==='\n';
function stringEnd(text,start){
 let index=start+1;
 while(index<text.length){if(text[index]==='\\'){index+=2;continue;}if(text[index++]==='"')return index;}
 throw Error('JSON string is incomplete.');
}
// Callers validate the complete original JSON before requesting object spans.
// This only locates source bytes; it never normalizes or reserializes values.
export function jsonObjectSourceSpans(text,open){
 let index=open+1;const entries=[];
 while(index<text.length){
  while(whitespace(text[index]))index++;
  if(text[index]==='}')return {entries,close:index};
  const end=stringEnd(text,index),key=JSON.parse(text.slice(index,end));index=end;
  while(whitespace(text[index]))index++;
  index++;while(whitespace(text[index]))index++;
  const start=index;let depth=0;
  while(index<text.length){
   const char=text[index];
   if(char==='"'){index=stringEnd(text,index);continue;}
   if(char==='{'||char==='[')depth++;
   else if(char==='}'||char===']'){if(depth===0)break;depth--;}
   else if(char===','&&depth===0)break;
   index++;
  }
  let stop=index;while(stop>start&&whitespace(text[stop-1]))stop--;
  entries.push({key,start,end:stop});
  if(text[index]==='}')return {entries,close:index};
  index++;
 }
 throw Error('JSON object is incomplete.');
}
