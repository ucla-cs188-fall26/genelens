export const WORKSPACE_SHAPE_HEADER='X-BioLens-Workspace-Shape';
export const OVERVIEW_SHAPE_HEADER='X-BioLens-Overview-Shape';
export const ACTION_ACK_SHAPE_HEADER='X-BioLens-Action-Ack-Shape';
export const COMPUTATION_RUN_SHAPE_HEADER='X-BioLens-Computation-Run-Shape';

// Observe serialized JSON, not arbitrary JS source objects. No recursive parser,
// semantic validation, depth limit or per-record registry is introduced.
export function workspaceJSONShape(text){
 const frames=[];let offset=0,objects=0,arrays=0,scalars=0,stringUnits=0,totalOwnKeys=0,totalOwnKeyUnits=0,maxOwnStringKeys=0,maxOwnKeyUnits=0,maxDepth=0;
 const digits=value=>{let result=1;while(value>=10){value=Math.floor(value/10);result++;}return result;};
 const arrayValue=()=>{const frame=frames.at(-1);if(frame?.array){frame.units+=digits(frame.keys-1);frame.keys++;}};
 while(offset<text.length){
  const char=text[offset++];
  if(char==='"'){
   let units=0;
   while(offset<text.length){const code=text[offset++];if(code==='"')break;if(code==='\\'){const escape=text[offset++];if(escape==='u')offset+=4;}units++;}
   stringUnits+=units;let next=offset;while(/\s/.test(text[next]||'')&&next<text.length)next++;
   if(text[next]===':'){const frame=frames.at(-1);frame.keys++;frame.units+=units;}
   else{arrayValue();scalars++;}
  }else if(char==='{'||char==='['){
   arrayValue();const array=char==='[';frames.push({array,keys:array?1:0,units:array?6:0});if(array)arrays++;else objects++;maxDepth=Math.max(maxDepth,frames.length);
  }else if(char==='}'||char===']'){
   const frame=frames.pop();totalOwnKeys+=frame.keys;totalOwnKeyUnits+=frame.units;maxOwnStringKeys=Math.max(maxOwnStringKeys,frame.keys);maxOwnKeyUnits=Math.max(maxOwnKeyUnits,frame.units);
  }else if(char==='t'||char==='f'||char==='n'||char==='-'||char>='0'&&char<='9'){
   arrayValue();scalars++;while(offset<text.length&&!/[\s,\]}]/.test(text[offset]))offset++;
  }
 }
 return Object.freeze({bytes:Buffer.byteLength(text),objects,arrays,scalars,stringUnits,totalOwnKeys,totalOwnKeyUnits,maxOwnStringKeys,maxOwnKeyUnits,maxDepth});
}

// Match Express's JSON stringify/escape settings and send EXACTLY those bytes.
// The extra header is constructor accounting metadata, not READ authority.
function sendPublicationJSON(res,value,header){
 const app=res.app,escape=app?.get('json escape'),replacer=app?.get('json replacer'),spaces=app?.get('json spaces');
 const text=JSON.stringify(value,replacer,spaces);
 const body=escape&&text?text.replace(/[<>&]/g,char=>char==='<'?'\\u003c':char==='>'?'\\u003e':'\\u0026'):text;
 if(typeof body==='string')res.set(header,JSON.stringify(workspaceJSONShape(body)));
 if(!res.get('Content-Type'))res.type('json');
 return res.send(body);
}
export function sendWorkspaceJSON(res,value){return sendPublicationJSON(res,value,WORKSPACE_SHAPE_HEADER);}
// Metadata for the exact overview envelope; it grants no client READ authority.
export function sendChromosomeOverviewJSON(res,value){return sendPublicationJSON(res,value,OVERVIEW_SHAPE_HEADER);}
export function sendActionAckJSON(res,value){return sendPublicationJSON(res,value,ACTION_ACK_SHAPE_HEADER);}
// Exact original authorized run bytes; this metadata grants no client authority.
export function sendComputationRunJSON(res,value){return sendPublicationJSON(res,value,COMPUTATION_RUN_SHAPE_HEADER);}
