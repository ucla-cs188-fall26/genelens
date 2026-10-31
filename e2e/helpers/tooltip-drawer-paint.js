/** Read-only geometry plus synchronous hit-test-only pointer-events probe.
 * Pointer-inert tooltip paint is otherwise omitted from elementsFromPoint.
 * No rAF, interaction, geometry, opacity or paint style changes during probe.
 */
export async function measureTooltipDrawerPaint(tooltip){return tooltip.evaluate(node=>{
 const rect=r=>({left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height});
 const intersect=(a,b)=>{const left=Math.max(a.left,b.left),top=Math.max(a.top,b.top),right=Math.min(a.right,b.right),bottom=Math.min(a.bottom,b.bottom);return right>left&&bottom>top?{left,top,right,bottom,width:right-left,height:bottom-top}:null;};
 const before=rect(node.getBoundingClientRect()),style=getComputedStyle(node),originalPointerEvents=style.pointerEvents,oldValue=node.style.getPropertyValue('pointer-events'),oldPriority=node.style.getPropertyPriority('pointer-events');
 const app=node.closest('.app')||document,drawers=[...app.querySelectorAll('.tool-drawer')].filter(item=>{const r=item.getBoundingClientRect(),s=getComputedStyle(item);return item.getClientRects().length&&r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'&&Number(s.opacity)>0;});
 let clip={left:0,top:0,right:innerWidth,bottom:innerHeight};const clips=[];
 for(let parent=node;parent;parent=parent.parentElement){const s=getComputedStyle(parent),r=parent.getBoundingClientRect(),clipX=/(auto|scroll|hidden|clip)/.test(s.overflowX),clipY=/(auto|scroll|hidden|clip)/.test(s.overflowY);if(clipX||clipY){const bound={left:clipX?r.left:-Infinity,right:clipX?r.right:Infinity,top:clipY?r.top:-Infinity,bottom:clipY?r.bottom:Infinity};clip=intersect(clip,bound);clips.push({tag:parent.tagName,className:parent.className,rect:rect(r),clipX,clipY});if(!clip)break;}}
 const glyphs=[],covered=[],clippedGlyphs=[];let totalGlyphs=0,after;
 try{
  node.style.setProperty('pointer-events','auto','important');
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let text;
  while((text=walker.nextNode()))for(let offset=0;offset<text.textContent.length;){const character=String.fromCodePoint(text.textContent.codePointAt(offset)),length=character.length;const range=document.createRange();range.setStart(text,offset);range.setEnd(text,offset+length);offset+=length;if(!character.trim())continue;totalGlyphs++;const raw=rect(range.getBoundingClientRect()),visible=clip&&intersect(raw,clip);if(!visible||visible.left!==raw.left||visible.top!==raw.top||visible.right!==raw.right||visible.bottom!==raw.bottom)clippedGlyphs.push({character,raw,visible});if(!visible)continue;const x=(visible.left+visible.right)/2,y=(visible.top+visible.bottom)/2,top=document.elementFromPoint(x,y),cover=drawers.find(drawer=>drawer===top||drawer.contains(top)),entry={character,raw,visible,point:{x,y},top:top?{tag:top.tagName,className:top.className}:null,coveredByDrawer:!!cover};glyphs.push(entry);if(cover)covered.push(entry);
  }
 }finally{if(oldValue)node.style.setProperty('pointer-events',oldValue,oldPriority);else node.style.removeProperty('pointer-events');after=rect(node.getBoundingClientRect());}
 return {text:node.textContent,tooltip:before,after,originalPointerEvents,restoredPointerEvents:getComputedStyle(node).pointerEvents,paint:{opacity:style.opacity,visibility:style.visibility,background:style.backgroundColor,zIndex:style.zIndex},drawers:drawers.map(item=>rect(item.getBoundingClientRect())),clips,clip,totalGlyphs,clippedGlyphs,glyphs,covered};
 });}
