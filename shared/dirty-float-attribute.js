/** Float32 attribute writer for presentation-owned buffers. Preserve every
 * pending component range until Three consumes it; one bounding range limits
 * upload bookkeeping even if many separated components change. */
const managedUploads=new WeakSet();
export function writeDirtyFloatComponent(attribute,index,value) {
  const next=Math.fround(value);
  if(attribute.array[index]===next)return false;
  if(!managedUploads.has(attribute)){
    const previous=attribute.onUploadCallback;
    // Three's first bufferData upload does not consume updateRanges itself.
    // This callback runs after either actual upload; clear acknowledged ranges
    // before forwarding so a caller's subsequent new dirtiness is retained.
    attribute.onUpload(function(){attribute.clearUpdateRanges();return previous.apply(this,arguments);});
    managedUploads.add(attribute);
  }
  attribute.array[index]=next;
  const ranges=attribute.updateRanges;
  let start=index,end=index+1;
  for(const range of ranges){start=Math.min(start,range.start);end=Math.max(end,range.start+range.count);}
  if(ranges.length){ranges[0].start=start;ranges[0].count=end-start;ranges.length=1;}
  else attribute.addUpdateRange(start,end-start);
  return true;
}
