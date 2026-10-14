import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
const LIMIT=128;
const validKey=key=>typeof key==='string'&&key.length<=220&&/^(?:limit:|detail:|jaspar:)/.test(key)&&!['__proto__','prototype','constructor'].includes(key);
export function automaticPresentationKey(key){
 if(typeof key!=='string'||! /^(?:limit:|detail:|jaspar:)/.test(key))return null;
 const type=key.startsWith('jaspar:')?key==='jaspar:query'?'jaspar:query:':key==='jaspar:page'?'jaspar:page:':null:key.slice(0,key.indexOf(':')+1);
 return type?type+'sha256:'+bytesToHex(sha256(new TextEncoder().encode('biolens-automatic-presentation-key/1\0'+key))):null;
}
const validValue=(key,value)=>key.startsWith('limit:')?Number.isInteger(value)&&value>=20&&value<=2000:key.startsWith('detail:')?typeof value==='boolean':key.startsWith('jaspar:query:')?typeof value==='string'&&value.length<=512:key.startsWith('jaspar:page:')?Number.isInteger(value)&&value>=0&&value<=100:false;
export function automaticPresentationValue(record,key,fallback){key=automaticPresentationKey(key);return validKey(key)&&validValue(key,record?.[key])?record[key]:fallback;}
export function updateAutomaticPresentation(record,key,next,fallback){
 key=automaticPresentationKey(key);
 if(!validKey(key))throw Error('Unsupported automatic presentation key.');
 const value=typeof next==='function'?next(validValue(key,record?.[key])?record[key]:fallback):next;
 if(!validValue(key,value))throw Error('Unsupported automatic presentation value.');
 const entries=Object.entries(record||{}).filter(([old,item])=>old!==key&&validKey(old)&&validValue(old,item));entries.push([key,value]);return Object.fromEntries(entries.slice(-LIMIT));
}
