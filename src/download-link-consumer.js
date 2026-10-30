/** Cleanup mechanism only, not source identity or admission. The producer must
 * supply its already funded packet and filename before allocating this consumer.
 * A browser request is an indivisible platform handoff, not native completion. */
export function createDownloadLinkConsumer(packet,name){
 if(!packet||typeof packet.isCurrent!=='function'||typeof packet.release!=='function'||typeof name!=='string'||!name)throw TypeError('Prepared packet and original filename required.');
 let anchor=null,released=false,requested=false,releasing=false;
 return Object.freeze({
  isCurrent:()=>!released&&packet.isCurrent(),
  mount(target){
   if(released)throw Error('Download consumer is already released.');
   if(anchor){if(anchor===target)return packet.isCurrent();throw Error('Download consumer is already mounted.');}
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
    // Failed cleanup retains the owner's funding and can be retried. A request
    // alone never starts an elapsed-time refund of source/Blob/URL backing.
    if(anchor){anchor.removeAttribute('href');anchor.removeAttribute('download');anchor.remove();anchor=null;}
    packet.release();packet=null;name=null;released=true;
   }finally{releasing=false;}
  },
 });
}
