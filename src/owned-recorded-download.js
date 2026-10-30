import {prepareOwnedRecordedRunExport} from './owned-recorded-run-derivatives.js';

/** One original recorded export and its actual link consumer. The caller must
 * release this owner when that consumer is removed. Requesting a browser
 * download is an indivisible platform handoff, not proof of native completion.
 * No elapsed-time callback refunds the source, Blob or URL backing. */
export async function prepareOwnedRecordedDownload(value,options={}){
 let name=options.name;
 if(typeof name!=='string'||!name)throw TypeError('Original download filename required.');
 const preparing=prepareOwnedRecordedRunExport(value,{scope:options.scope,artifact:options.artifact,isCurrent:options.isCurrent,signal:options.signal,downloadName:name});value=null;options=null;
 let packet=await preparing,anchor=null,released=false,requested=false,releasing=false;
 return Object.freeze({
  isCurrent:()=>!released&&packet.isCurrent(),
  mount(target){
   if(released||anchor)throw Error('Download consumer is already mounted or released.');
   if(target?.tagName!=='A'||typeof target.click!=='function'||typeof target.removeAttribute!=='function'||typeof target.remove!=='function')throw TypeError('Original anchor consumer required.');
   if(!packet.isCurrent())return false;
   anchor=target;anchor.download=name;anchor.href=packet.url;return true;
  },
  request(){
   if(released||requested||!anchor||!packet.isCurrent())return false;
   anchor.click();requested=true;return true;
  },
  release(){
   if(released||releasing)return;
   releasing=true;
   try{
    // Do not refund backing while a link still retains the URL. If cleanup
    // throws, keep this owner charged and allow the actual consumer to retry.
    if(anchor){anchor.removeAttribute('href');anchor.remove();anchor=null;}
    packet.release();packet=null;name=null;released=true;
   }finally{releasing=false;}
  },
 });
}
