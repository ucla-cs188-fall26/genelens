/** Measured presentation only; no target/command/scientific admission. */
export function contextMenuPosition(point,size,viewport,margin=8){
 margin=Number.isFinite(margin)?Math.max(0,margin):8;
 const width=Number.isFinite(viewport?.width)?Math.max(0,viewport.width):0,height=Number.isFinite(viewport?.height)?Math.max(0,viewport.height):0;
 const xMargin=Math.min(margin,width/2),yMargin=Math.min(margin,height/2),maxWidth=Math.max(0,width-2*xMargin),maxHeight=Math.max(0,height-2*yMargin);
 const measuredWidth=Math.min(maxWidth,Math.max(0,Number.isFinite(size?.width)?size.width:maxWidth)),measuredHeight=Math.min(maxHeight,Math.max(0,Number.isFinite(size?.height)?size.height:maxHeight));
 return {left:Math.max(xMargin,Math.min(width-xMargin-measuredWidth,Number.isFinite(point?.x)?point.x:xMargin)),top:Math.max(yMargin,Math.min(height-yMargin-measuredHeight,Number.isFinite(point?.y)?point.y:yMargin)),maxWidth,maxHeight};
}
