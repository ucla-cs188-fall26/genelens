import {Matrix4,Vector3} from 'three';

// Read-only readiness for the actual connected caption, before any PNG capture.
export async function motifCaptionGlyphReadiness(page){
 const title=page.locator('.scene-evidence-spatial-title').filter({hasText:'Motif predictions'});
 if(await title.count()!==1)return {connected:false,full:0,visible:0};
 return title.evaluate(node=>{
  const box=node.getBoundingClientRect(),walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let text,visible=0;
  while((text=walker.nextNode()))for(let index=0;index<text.length;index++){
   if(/\s/.test(text.textContent[index]))continue;const range=document.createRange();range.setStart(text,index);range.setEnd(text,index+1);const r=range.getBoundingClientRect();
   if(r.width>0&&r.height>0&&r.left>=Math.max(0,box.left)&&r.right<=Math.min(innerWidth,box.right)&&r.top>=Math.max(0,box.top)&&r.bottom<=Math.min(innerHeight,box.bottom))visible++;
  }
  return {connected:node.isConnected,full:Array.from(node.textContent).filter(character=>character.trim()).length,visible};
 });
}

// Read-only diagnosis of the original composited page and existing mesh picker.
// No DOM visibility/style edits, added mesh, renderer call or source authority.
export async function inspectMotifLanePaint(page,capture){
 const title=page.locator('.scene-evidence-spatial-title').filter({hasText:'Motif predictions'});
 const measured=await title.evaluate(node=>{
  const box=node.getBoundingClientRect(),style=getComputedStyle(node),canvas=document.querySelector('.scene canvas'),c=canvas.getBoundingClientRect(),walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),glyphs=[];let text;
  while((text=walker.nextNode()))for(let index=0;index<text.length&&glyphs.length<48;index++){
   if(/\s/.test(text.textContent[index]))continue;const range=document.createRange();range.setStart(text,index);range.setEnd(text,index+1);const r=range.getBoundingClientRect();
   if(r.width<=0||r.height<=0||r.left<Math.max(0,box.left)||r.right>Math.min(innerWidth,box.right)||r.top<Math.max(0,box.top)||r.bottom>Math.min(innerHeight,box.bottom))continue;
   glyphs.push({character:text.textContent[index],rect:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}});
  }
  const paintAncestors=[];for(let parent=node;parent&&paintAncestors.length<12;parent=parent.parentElement){const paint=getComputedStyle(parent);paintAncestors.push({tag:parent.tagName,className:String(parent.className).slice(0,160),opacity:paint.opacity,background:paint.backgroundColor,filter:paint.filter,mixBlendMode:paint.mixBlendMode});if(parent.classList.contains('scene'))break;}
  const detail={point:[0,0,0]};canvas.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));
  return {text:node.textContent,fullGlyphCount:Array.from(node.textContent).filter(character=>character.trim()).length,paintAncestors,rect:{left:box.left,top:box.top,right:box.right,bottom:box.bottom},style:{color:style.color,background:style.backgroundColor,opacity:style.opacity,fontSize:style.fontSize,textShadow:style.textShadow,boxShadow:style.boxShadow,borderRadius:style.borderRadius,overflow:style.overflow,textOverflow:style.textOverflow},canvas:{left:c.left,top:c.top,width:c.width,height:c.height},glyphs,camera:detail.snapshot};
 });
 const camera=measured.camera;
 if(!camera?.projectionMatrix||!camera?.matrixWorldInverse)throw Error('Existing actual camera snapshot is required for the lane probe.');
 const inverse=new Matrix4().fromArray(camera.projectionMatrix).multiply(new Matrix4().fromArray(camera.matrixWorldInverse)).invert(),points=[];
 for(const glyph of measured.glyphs){const r=glyph.rect;for(const[x,y]of [[(r.left+r.right)/2,(r.top+r.bottom)/2],[r.left+.25,r.top+.25],[r.right-.25,r.top+.25],[r.left+.25,r.bottom-.25],[r.right-.25,r.bottom-.25]])points.push(new Vector3(2*(x-measured.canvas.left)/measured.canvas.width-1,1-2*(y-measured.canvas.top)/measured.canvas.height,0).applyMatrix4(inverse).toArray());}
 const contacts=await page.locator('.scene canvas').evaluate((canvas,points)=>points.map(point=>{const detail={point,inspectGeometry:true};canvas.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));const snapshot=detail.snapshot;return {projected:snapshot?.projected,hits:snapshot?.geometry?.hits?.map(({trackId,genomicTarget,type,instanceId,recordId})=>({trackId,genomicTarget,type,instanceId,recordId}))??[]};}),points);
 const png=await capture();
 const pixels=await page.evaluate(async({encoded,glyphs,color})=>{
  const image=await createImageBitmap(await(await fetch('data:image/png;base64,'+encoded)).blob()),canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);image.close();
  const foreground=(color.match(/[\d.]+/g)||[]).slice(0,3).map(Number),luminance=rgb=>rgb.reduce((sum,value,index)=>{const c=value/255;return sum+[.2126,.7152,.0722][index]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);},0),fg=luminance(foreground);
  return glyphs.map(({rect:r})=>{const left=Math.max(0,Math.ceil(r.left)),top=Math.max(0,Math.ceil(r.top)),right=Math.min(canvas.width,Math.floor(r.right)),bottom=Math.min(canvas.height,Math.floor(r.bottom)),ratios=[];if(right<=left||bottom<=top)return null;const data=context.getImageData(left,top,right-left,bottom-top).data;for(let i=0;i<data.length;i+=4){const bg=luminance([data[i],data[i+1],data[i+2]]);ratios.push((Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05));}ratios.sort((a,b)=>a-b);return {samples:ratios.length,min:ratios[0],median:ratios[Math.floor(ratios.length/2)],max:ratios.at(-1)};});
 },{encoded:png.toString('base64'),glyphs:measured.glyphs,color:measured.style.color});
 const after=await page.locator('.scene canvas').evaluate(canvas=>{const detail={point:[0,0,0]};canvas.dispatchEvent(new CustomEvent('biolens:camera-snapshot',{detail}));return detail.snapshot;});
 const glyphs=measured.glyphs.map((glyph,index)=>{const rays=contacts.slice(index*5,index*5+5);return {...glyph,rays,centerOnMotif:rays[0]?.hits[0]?.trackId==='automatic-motifs',allCornersOnMotif:rays.length===5&&rays.every(ray=>ray.hits[0]?.trackId==='automatic-motifs'),paint:pixels[index]};});
 return {png,receipt:{...measured,glyphs,cameraStable:JSON.stringify(camera.position)===JSON.stringify(after?.position)&&JSON.stringify(camera.projectionMatrix)===JSON.stringify(after?.projectionMatrix)&&JSON.stringify(camera.matrixWorldInverse)===JSON.stringify(after?.matrixWorldInverse),centerOnMotif:glyphs.filter(glyph=>glyph.centerOnMotif).length,allCornersOnMotif:glyphs.filter(glyph=>glyph.allCornersOnMotif).length,qualification:'Original current DOM title plus original mesh raycasts and actual composited screenshot pixels only. Reported ratios compare computed foreground to pixels within glyph boxes, which include antialiasing/text/material lighting; not isolated background samples or blanket contrast/AT acceptance. Raycast overlap alone does not mean DOM text is hidden. No paint/style/geometry/source changes.'}};
}
