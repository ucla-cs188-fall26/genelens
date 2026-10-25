const invalid=()=>{throw TypeError('Evidence equality requires supported finite JSON values.');};
function kind(value){
 if(value===null)return 'null';
 const type=typeof value;
 if(type==='number'){if(!Number.isFinite(value))invalid();return type;}
 if(type==='string'||type==='boolean')return type;
 if(type!=='object')invalid();
 if(Array.isArray(value))return 'array';
 const prototype=Object.getPrototypeOf(value);
 if(prototype!==Object.prototype&&prototype!==null)invalid();
 return 'object';
}

// Strict wire parsing already bounds JSON depth/bytes. This comparator adds no
// lower node/key limit and never constructs serialized canonical subtrees.
// Frames are depth cursors, not a list of all pending child pairs.
export function sameEvidenceJSON(left,right,{onWorkspace,preserveSignedZero=false}={}){
 const stack=[],leftPath=new Set(),rightPath=new Set();let keySlots=0;
 const observe=(extra=0)=>{if(onWorkspace)onWorkspace({frames:stack.length,keySlots:keySlots+extra});};
 for(;;){
  const type=kind(left),other=kind(right);
  if(type!==other)return false;
  if(type==='array'||type==='object'){
   if(preserveSignedZero)for(const value of [left,right]){
    for(const key of Reflect.ownKeys(value)){
     const descriptor=Object.getOwnPropertyDescriptor(value,key);
     if(typeof key!=='string'||!Object.hasOwn(descriptor,'value')||type==='object'&&!descriptor.enumerable||type==='array'&&key!=='length'&&(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=value.length))invalid();
    }
   }
   if(leftPath.has(left)||rightPath.has(right))invalid();
   let keys=null,length;
   if(type==='array'){if(left.length!==right.length)return false;length=left.length;}
   else{
    keys=Object.keys(left);const rightKeys=Object.keys(right);
    observe(keys.length+rightKeys.length);
    if(keys.length!==rightKeys.length)return false;
    length=keys.length;
   }
   stack.push({left,right,keys,length,index:0});leftPath.add(left);rightPath.add(right);keySlots+=keys?.length||0;observe();
  }else if(type==='number'&&preserveSignedZero?!Object.is(left,right):left!==right)return false;
  let child=false;
  while(stack.length){
   const frame=stack[stack.length-1];
   if(frame.index===frame.length){stack.pop();leftPath.delete(frame.left);rightPath.delete(frame.right);keySlots-=frame.keys?.length||0;observe();continue;}
   const key=frame.keys?frame.keys[frame.index++]:String(frame.index++),a=Object.getOwnPropertyDescriptor(frame.left,key),b=Object.getOwnPropertyDescriptor(frame.right,key);
   if(!a||!Object.hasOwn(a,'value'))invalid();
   if(!b||frame.keys&&!b.enumerable)return false;
   if(!Object.hasOwn(b,'value'))invalid();
   left=a.value;right=b.value;child=true;break;
  }
  if(!child)return true;
 }
}
