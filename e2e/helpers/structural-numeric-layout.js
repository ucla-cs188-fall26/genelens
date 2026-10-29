import {expect} from '@playwright/test';

export async function expectStructuralNumericLayout(field){
 const layout=await field.evaluate(element=>{
  const label=element.closest('label'),text=[...label.childNodes].find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim()),range=element.ownerDocument.createRange();
  if(!text)throw Error('The numeric control requires a visible label.');
  range.selectNodeContents(text);const caption=range.getBoundingClientRect(),input=element.getBoundingClientRect();
  return {inputTop:input.top,textBottom:caption.bottom,height:input.height};
 });
 expect(layout.inputTop).toBeGreaterThanOrEqual(layout.textBottom+4);
 expect(layout.height).toBeGreaterThanOrEqual(44);
}

export async function expectFullyVisibleNumericField(field,testInfo){
 await expect(field).toBeFocused();
 const visibility=await field.evaluate(element=>{
  const document=element.ownerDocument,window=document.defaultView,input=element.getBoundingClientRect(),clip={left:0,top:0,right:window.innerWidth,bottom:window.innerHeight},ancestors=[];
  for(let parent=element.parentElement;parent;parent=parent.parentElement){
   const style=window.getComputedStyle(parent),clipsX=/^(auto|scroll|hidden|clip)$/.test(style.overflowX),clipsY=/^(auto|scroll|hidden|clip)$/.test(style.overflowY);
   if(!clipsX&&!clipsY)continue;
   const rect=parent.getBoundingClientRect(),bounds={left:rect.left+parent.clientLeft,top:rect.top+parent.clientTop,right:rect.left+parent.clientLeft+parent.clientWidth,bottom:rect.top+parent.clientTop+parent.clientHeight};
   if(clipsX){clip.left=Math.max(clip.left,bounds.left);clip.right=Math.min(clip.right,bounds.right);}
   if(clipsY){clip.top=Math.max(clip.top,bounds.top);clip.bottom=Math.min(clip.bottom,bounds.bottom);}
   ancestors.push({tag:parent.tagName,className:parent.className,clipsX,clipsY,...bounds});
  }
  const points=[[input.left+2,input.top+2],[input.right-2,input.top+2],[input.left+2,input.bottom-2],[input.right-2,input.bottom-2]].map(([x,y])=>({x,y,hit:document.elementFromPoint(x,y)===element}));
  return {input:{left:input.left,top:input.top,right:input.right,bottom:input.bottom,width:input.width,height:input.height},clip,visibleWidth:Math.max(0,Math.min(input.right,clip.right)-Math.max(input.left,clip.left)),visibleHeight:Math.max(0,Math.min(input.bottom,clip.bottom)-Math.max(input.top,clip.top)),points,ancestors};
 });
 await testInfo.attach('focused-numeric-field-visibility',{body:JSON.stringify(visibility),contentType:'application/json'});
 expect(visibility.input.left).toBeGreaterThanOrEqual(visibility.clip.left);
 expect(visibility.input.right).toBeLessThanOrEqual(visibility.clip.right);
 expect(visibility.input.top).toBeGreaterThanOrEqual(visibility.clip.top);
 expect(visibility.input.bottom).toBeLessThanOrEqual(visibility.clip.bottom);
 expect(visibility.visibleHeight).toBeGreaterThanOrEqual(44);
 expect(visibility.points.every(point=>point.hit)).toBe(true);
}
