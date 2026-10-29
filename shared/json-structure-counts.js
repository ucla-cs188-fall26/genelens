// Constructor accounting for ALREADY serialized JSON. Counts grant no source
// authority, retain no text and never traverse the original caller objects.
export function jsonStructureCounts(text,utf8Bytes){
 const frames=[];let offset=0,objects=0,arrays=0,scalars=0,stringUnits=0,totalOwnKeys=0,totalOwnKeyUnits=0,maxOwnStringKeys=0,maxOwnKeyUnits=0,maxDepth=0;
 const digits=value=>{let result=1;while(value>=10){value=Math.floor(value/10);result++;}return result;};
 const arrayValue=()=>{const frame=frames.at(-1);if(frame?.array){frame.units+=digits(frame.keys-1);frame.keys++;}};
 while(offset<text.length){const char=text[offset++];if(char==='"'){let units=0;while(offset<text.length){const code=text[offset++];if(code==='"')break;if(code==='\\'){const escape=text[offset++];if(escape==='u')offset+=4;}units++;}stringUnits+=units;let next=offset;while(/\s/.test(text[next]||'')&&next<text.length)next++;if(text[next]===':'){const frame=frames.at(-1);frame.keys++;frame.units+=units;}else{arrayValue();scalars++;}}
  else if(char==='{'||char==='['){arrayValue();const array=char==='[';frames.push({array,keys:array?1:0,units:array?6:0});if(array)arrays++;else objects++;maxDepth=Math.max(maxDepth,frames.length);}
  else if(char==='}'||char===']'){const frame=frames.pop();totalOwnKeys+=frame.keys;totalOwnKeyUnits+=frame.units;maxOwnStringKeys=Math.max(maxOwnStringKeys,frame.keys);maxOwnKeyUnits=Math.max(maxOwnKeyUnits,frame.units);}
  else if(char==='t'||char==='f'||char==='n'||char==='-'||char>='0'&&char<='9'){arrayValue();scalars++;while(offset<text.length&&!/[\s,\]}]/.test(text[offset]))offset++;}}
 return Object.freeze({bytes:utf8Bytes,objects,arrays,scalars,stringUnits,totalOwnKeys,totalOwnKeyUnits,maxOwnStringKeys,maxOwnKeyUnits,maxDepth});
}
