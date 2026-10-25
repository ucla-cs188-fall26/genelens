const fields=['id','author','color','label','points','anchor'],anchorFields=['genome','chrom','sceneLevel','center','span'];
const own=(value,key)=>{const descriptor=value&&typeof value==='object'?Object.getOwnPropertyDescriptor(value,key):null;return descriptor&&Object.hasOwn(descriptor,'value')?descriptor.value:undefined;};
const exactKeys=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value))&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)&&Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'));
export function inkInspectionScope(scope){return {owner:own(scope,'owner'),isCurrent:own(scope,'isCurrent')};}
export function viewportInkMetadata(record){const points=own(record,'points');return {id:own(record,'id'),author:own(record,'author'),color:own(record,'color'),pointCount:Array.isArray(points)?points.length:null};}
export function viewportInkLabel(record,index){const label=own(record,'label');return typeof label==='string'&&label.trim()?label:`Viewport stroke ${index+1}`;}
export function viewportInkAnchor(record){const anchor=own(record,'anchor');return Object.fromEntries(anchorFields.map(key=>[key,own(anchor,key)]));}
export function validViewportInkAnchor(record){
 const anchor=viewportInkAnchor(record);
 return ['genome','chrom'].every(key=>typeof anchor[key]==='string'&&anchor[key].length>0&&anchor[key].length<=80)&&['sequence','chromosome','genome'].includes(anchor.sceneLevel)&&Number.isFinite(anchor.center)&&Math.abs(anchor.center)<=1e12&&Number.isFinite(anchor.span)&&anchor.span>=12&&anchor.span<=5e9;
}
export function viewportInkPreview(record){
 const points=own(record,'points');
 if(!Array.isArray(points)||points.length<2||points.length>1024)return {ready:false,reason:'The retained mark does not contain 2–1024 previewable viewport points.'};
 const values=[];
 for(let index=0;index<points.length;index++){
  const point=own(points,String(index));
  if(!Array.isArray(point)||point.length!==2)return {ready:false,reason:'Some retained viewport points cannot be previewed.'};
  const x=own(point,'0'),y=own(point,'1');
  if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return {ready:false,reason:'Some retained points are outside the recorded normalized viewport.'};
  values.push(`${x},${y}`);
 }
 const color=own(record,'color'),first=own(points,'0');return {ready:true,points:values.join(' '),x:own(first,'0'),y:own(first,'1'),color:typeof color==='string'&&/^#[\da-f]{6}$/i.test(color)?color:'currentColor',label:typeof own(record,'label')==='string'?own(record,'label'):''};
}
/** Only canonical recorded fields certify a cloned occurrence as unchanged.
 * Unknown records remain inspectable by literal identity under the parent scope. */
export function sameViewportInkRecord(left,right){
 if(Object.is(left,right))return true;
 if(!exactKeys(left,fields)||!exactKeys(right,fields))return false;
 if(!validViewportInkAnchor(left)||!validViewportInkAnchor(right))return false;
 if(typeof own(left,'id')!=='string'||typeof own(left,'label')!=='string'||typeof own(left,'color')!=='string'||!/^#[\da-f]{6}$/i.test(own(left,'color'))||own(left,'label').length>200)return false;
 for(const key of ['id','author','color','label'])if(!Object.is(own(left,key),own(right,key)))return false;
 const a=own(left,'anchor'),b=own(right,'anchor');if(!exactKeys(a,anchorFields)||!exactKeys(b,anchorFields))return false;
 for(const key of anchorFields)if(!Object.is(own(a,key),own(b,key)))return false;
 const ap=own(left,'points'),bp=own(right,'points');if(!Array.isArray(ap)||!Array.isArray(bp)||ap.length!==bp.length||ap.length<2||ap.length>1024)return false;
 for(let index=0;index<ap.length;index++){const av=own(ap,String(index)),bv=own(bp,String(index));if(!Array.isArray(av)||!Array.isArray(bv)||av.length!==2||bv.length!==2)return false;for(const coordinate of ['0','1']){const value=own(av,coordinate);if(!Number.isFinite(value)||value<0||value>1||!Object.is(value,own(bv,coordinate)))return false;}}
 return true;
}
export function viewportInkLocationAvailability(record,location){
 if(!validViewportInkAnchor(record))return {enabled:false,reason:'This mark has no valid recorded view location to restore.'};
 const anchor=viewportInkAnchor(record);
 if(anchor.genome!==location?.genome||anchor.chrom!==location?.chrom)return {enabled:false,reason:'The saved view belongs to another assembly or chromosome. Open a compatible source before restoring it.'};
 return {enabled:true,reason:null};
}
