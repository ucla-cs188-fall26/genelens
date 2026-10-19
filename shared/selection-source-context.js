/** Explicit inspection provenance is not permission to edit a working interval. */
export function inspectionSelectionContext(payload){
 const context=payload?.sourceContext;
 if(context===undefined)return null;
 const keys=['inspectionOnly','domain','genome','chrom','start','end','sourceVersion'];
 const text=(value,max)=>typeof value==='string'&&value.length>0&&value.length<=max&&!/[\u0000-\u001f\u007f]/.test(value);
 const legacyReference=context&&context.domain==='reference'&&!Object.hasOwn(context,'inspectionOnly');
 if(!context||typeof context!=='object'||Array.isArray(context)||Object.keys(context).some(key=>!keys.includes(key))||!(context.inspectionOnly===true||legacyReference)||payload.kind!==undefined||!['reference','project'].includes(context.domain)||!text(context.genome,4096)||!text(context.chrom,4096)||!Number.isSafeInteger(context.start)||!Number.isSafeInteger(context.end)||context.start<0||context.end<context.start||legacyReference&&context.end===context.start||context.end>5e9||context.start!==payload.start||context.end!==payload.end||!(context.sourceVersion===null||text(context.sourceVersion,1024)))throw new Error('Invalid inspection selection source context.');
 return {inspectionOnly:true,domain:context.domain,genome:context.genome,chrom:context.chrom,start:context.start,end:context.end,sourceVersion:context.sourceVersion};
}
