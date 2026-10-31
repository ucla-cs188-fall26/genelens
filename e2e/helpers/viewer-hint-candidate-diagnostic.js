/** Diagnostic only, never acceptance: replay one measured CSS candidate and
 * synchronously restore every modified inline property before returning. */
export async function inspectViewerHintCandidate(hint){return hint.evaluate(node=>{
 const box=element=>{const r=element.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
 const style=element=>{const s=getComputedStyle(element);return {bottom:s.bottom,top:s.top,left:s.left,right:s.right,maxWidth:s.maxWidth,width:s.width,position:s.position,transition:s.transition,transform:s.transform,display:s.display,visibility:s.visibility,opacity:s.opacity};};
 const scene=node.closest('.scene'),dock=scene.closest('.app').querySelector('.studio-bottom-dock'),before=box(node),bounds=box(scene),dockRect=box(dock),computed=style(node);
 const obstacles=[...scene.querySelectorAll('.scene-record-card,.scene-view-information'),dock].map(element=>({tag:element.tagName,className:element.className,rect:box(element),style:style(element),clientRects:element.getClientRects().length}));
 const saved=['left','max-width','bottom'].map(property=>({property,value:node.style.getPropertyValue(property),priority:node.style.getPropertyPriority(property)}));
 const width=Math.floor(bounds.right-12-before.left),offset=parseFloat(computed.bottom)+before.bottom-(dockRect.top-12);let candidate;
 try{node.style.setProperty('max-width',width+'px');node.style.setProperty('bottom',offset+'px');candidate={rect:box(node),style:style(node),inline:node.style.cssText};}
 finally{for(const entry of saved){if(entry.value)node.style.setProperty(entry.property,entry.value,entry.priority);else node.style.removeProperty(entry.property);}}
 return {before,computed,bounds,dockRect,obstacles,width,offset,candidate,restored:box(node),scope:'MANUAL synchronous candidate geometry probe, NOT a natural user-flow success. No frame wait, focus/camera/data change; inline priorities restored exactly.'};
 });}
