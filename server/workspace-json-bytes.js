import {createHash} from 'node:crypto';

// Generous: workspaces keep full snapshots/history and legitimately grow past 50MB / 4M nodes.
export const WORKSPACE_READ_LIMITS=Object.freeze({maxBytes:1024*1024*1024,chunkBytes:64*1024,maxActive:2,maxWaiting:8,deadlineMs:5000,maxAttempts:3,maxDepth:128,maxNodes:64000000});
export function readLimits(overrides={}){
  const result={...WORKSPACE_READ_LIMITS,...overrides};
  for(const key of Object.keys(result))if(!Object.hasOwn(WORKSPACE_READ_LIMITS,key)||!Number.isSafeInteger(result[key])||result[key]<1||result[key]>WORKSPACE_READ_LIMITS[key])throw new TypeError('Invalid workspace read limit: '+key);
  return Object.freeze(result);
}
export const byteDigest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const strictJSONText=bytes=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);

/** Byte scanner: no parsed payload retained. JSON.parse-compatible last keys win. */
export function inspectJSONBytes(bytes,{maxDepth=128,maxNodes=4000000,legacy=false}={}){
  const decoder=new TextDecoder('utf-8',{fatal:true});
  for(let offset=0;offset<bytes.length;offset+=65536)decoder.decode(bytes.subarray(offset,offset+65536),{stream:true});
  decoder.decode();
  let position=0,nodes=0,ranges=new Map();
  const fail=()=>{throw new Error('Invalid or over-budget workspace JSON bytes.');};
  const whitespace=()=>{while([32,9,10,13].includes(bytes[position]))position++;};
  function string(decode=false){
    const start=position;if(bytes[position++]!==34)fail();
    while(position<bytes.length){const value=bytes[position++];if(value===34)return decode?JSON.parse(strictJSONText(bytes.subarray(start,position))):null;if(value<32)fail();if(value===92){const escaped=bytes[position++];if(escaped===117){for(let i=0;i<4;i++)if(!/[0-9a-f]/i.test(String.fromCharCode(bytes[position++]||0)))fail();}else if(![34,92,47,98,102,110,114,116].includes(escaped))fail();}}
    fail();
  }
  function value(depth,role=null){
    if(depth>maxDepth||++nodes>maxNodes)fail();whitespace();const start=position,token=bytes[position];
    if(token===123){
      position++;whitespace();const local=role==='workspaces'?new Map():null;
      if(bytes[position]!==125)for(;;){
        if(++nodes>maxNodes)fail();const key=string(role==='root'||role==='workspaces');whitespace();if(bytes[position++]!==58)fail();
        whitespace();const first=position,childRole=role==='root'&&key==='workspaces'?'workspaces':null;value(depth+1,childRole);
        if(local)local.set(key,Object.freeze({offset:first,length:position-first,digest:byteDigest(bytes.subarray(first,position))}));
        whitespace();if(bytes[position]!==44)break;position++;whitespace();
      }
      if(bytes[position++]!==125)fail();if(local)ranges=local;
    }else if(token===91){
      position++;whitespace();if(bytes[position]!==93)for(;;){value(depth+1);whitespace();if(bytes[position]!==44)break;position++;}
      if(bytes[position++]!==93)fail();
    }else if(token===34)string();
    else if(token===116||token===102||token===110){const literal=token===116?'true':token===102?'false':'null';for(const char of literal)if(bytes[position++]!==char.charCodeAt(0))fail();}
    else{
      if(bytes[position]===45)position++;if(bytes[position]===48)position++;else{if(!(bytes[position]>=49&&bytes[position]<=57))fail();while(bytes[position]>=48&&bytes[position]<=57)position++;}
      if(bytes[position]===46){position++;if(!(bytes[position]>=48&&bytes[position]<=57))fail();while(bytes[position]>=48&&bytes[position]<=57)position++;}
      if(bytes[position]===69||bytes[position]===101){position++;if(bytes[position]===43||bytes[position]===45)position++;if(!(bytes[position]>=48&&bytes[position]<=57))fail();while(bytes[position]>=48&&bytes[position]<=57)position++;}
    }
    if(role==='workspaces'&&token!==123)ranges=new Map();
    return start;
  }
  value(0,legacy?'root':null);whitespace();if(position!==bytes.length)fail();return {ranges,nodes};
}

/** Index the SAME already JSON.parse-validated startup bytes without retaining
 * payloads or recursively traversing them again. Over-budget heads stay indexed
 * and become explicitly unavailable on read, not omitted during legacy loading. */
export function indexLegacyWorkspaceRanges(bytes,parsed){
  if(!parsed||typeof parsed!=='object'||!parsed.workspaces||typeof parsed.workspaces!=='object'||Array.isArray(parsed.workspaces))throw new Error('Invalid legacy workspace tables.');
  let position=0,ranges=new Map();
  const whitespace=()=>{while([32,9,10,13].includes(bytes[position]))position++;};
  const quoted=(decode=false)=>{const start=position++;while(position<bytes.length){const char=bytes[position++];if(char===92){position++;continue;}if(char===34)return decode?JSON.parse(strictJSONText(bytes.subarray(start,position))):null;}throw new Error('Invalid validated legacy token.');};
  function skip(){
    whitespace();if(bytes[position]===34){quoted();return;}
    if(bytes[position]===123||bytes[position]===91){
      let depth=0;do{const char=bytes[position];if(char===34){quoted();continue;}position++;if(char===123||char===91)depth++;else if(char===125||char===93)depth--;}while(depth&&position<bytes.length);
      if(depth)throw new Error('Invalid validated legacy container.');return;
    }
    while(position<bytes.length&&![44,125,93,32,9,10,13].includes(bytes[position]))position++;
  }
  function object(workspaces){
    const local=new Map();position++;whitespace();if(bytes[position]!==125)for(;;){
      const key=quoted(true);whitespace();if(bytes[position++]!==58)throw new Error('Invalid validated legacy key.');whitespace();
      if(!workspaces&&key==='workspaces'){
        if(bytes[position]===123)ranges=object(true);else{skip();ranges=new Map();}
      }else{const start=position;skip();if(workspaces)local.set(key,Object.freeze({offset:start,length:position-start,digest:byteDigest(bytes.subarray(start,position))}));}
      whitespace();if(bytes[position]!==44)break;position++;whitespace();
    }
    if(bytes[position++]!==125)throw new Error('Invalid validated legacy object.');return local;
  }
  whitespace();if(bytes[position]!==123)throw new Error('Invalid legacy database.');object(false);whitespace();if(position!==bytes.length)throw new Error('Invalid legacy trailing bytes.');
  const keys=Object.keys(parsed.workspaces);if(keys.length!==ranges.size||keys.some(key=>!ranges.has(key)))throw new Error('Legacy byte index does not match loaded tables.');return ranges;
}
