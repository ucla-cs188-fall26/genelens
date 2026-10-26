const space=char=>char===' '||char==='\t'||char==='\n'||char==='\r';
function stringEnd(text,start){
  let index=start+1;
  while(index<text.length){if(text[index]==='\\'){index+=2;continue;}if(text[index++]==='"')return index;}
  throw Error('JSON string is incomplete.');
}
export function readLosslessJSONObject(text){
  if(typeof text!=='string')throw Error('Input model must remain a JSON text draft.');
  const model=JSON.parse(text);
  if(!model||typeof model!=='object'||Array.isArray(model))throw Error('Advanced input must be a JSON object.');
  let index=text.indexOf('{')+1;const entries=[];
  while(index<text.length){
    while(space(text[index]))index++;
    if(text[index]==='}')return {model,entries,close:index};
    const keyStart=index,keyEnd=stringEnd(text,index),key=JSON.parse(text.slice(keyStart,keyEnd));
    index=keyEnd;while(space(text[index]))index++;index++;while(space(text[index]))index++;
    const start=index;let depth=0;
    while(index<text.length){
      const char=text[index];
      if(char==='"'){index=stringEnd(text,index);continue;}
      if(char==='['||char==='{')depth++;
      else if(char===']'||char==='}'){if(depth===0)break;depth--;}
      else if(char===','&&depth===0)break;
      index++;
    }
    let end=index;while(end>start&&space(text[end-1]))end--;
    entries.push({key,keyStart,start,end});
    if(text[index]==='}')return {model,entries,close:index};
    index++;
  }
  throw Error('Input object is incomplete.');
}

/** Original array element spans; parsing never reserializes unedited values. */
export function readLosslessJSONArray(text){
 const model=JSON.parse(text);if(!Array.isArray(model))throw Error('The original field must be a JSON array.');
 const entries=[];let index=text.indexOf('[')+1;
 while(index<text.length){
  while(space(text[index]))index++;if(text[index]===']')return {model,entries};
  const start=index;let depth=0;
  while(index<text.length){const char=text[index];if(char==='"'){index=stringEnd(text,index);continue;}if(char==='['||char==='{')depth++;else if(char===']'||char==='}'){if(depth===0)break;depth--;}else if(char===','&&depth===0)break;index++;}
  let end=index;while(end>start&&space(text[end-1]))end--;entries.push({start,end});if(text[index]===']')return {model,entries};index++;
 }
 throw Error('The original array is incomplete.');
}
