import {clippedPopupObstacle} from './scene-popup.js';

const overlaps=(a,b)=>a.left<b.left+b.width&&a.left+a.width>b.left&&a.top<b.top+b.height&&a.top+a.height>b.top;
/** Card-only fallback. Existing automatic placement wins unless its real title
 * controls lie under top chrome. Body content remains in the original scroller. */
export function cardHeaderSafeBounds(bounds,target,header,chrome){
 const title={left:target.left+header.left,top:target.top+header.top,width:header.width,height:header.height};
 if(!chrome.some(rect=>overlaps(title,rect)))return bounds;
 const across=chrome.filter(rect=>target.left<rect.left+rect.width&&target.left+target.width>rect.left);
 const top=Math.max(bounds.top,...across.map(rect=>rect.top+rect.height+6));
 // Never squeeze the actual header/Close out of the card. Impossible smaller
 // scenes keep the existing fallback, rather than hiding a control or record.
 if(bounds.bottom-top<header.top+header.height+header.bottom)return bounds;
 return {...bounds,top};
}
export function measuredCardHeaderBounds(canvas,bounds,target,node){
 const header=node.querySelector(':scope > header');if(!header)return bounds;
 const root=canvas.closest('[data-scene-popup-root]')||canvas.closest('.studio-app');if(!root)return bounds;
 const chrome=[...root.querySelectorAll('.viewer-toolbar,.view-footer,.viewport-title,.scene-heading')].filter(element=>element.getClientRects().length).map(element=>clippedPopupObstacle(element.getBoundingClientRect(),bounds)).filter(Boolean);
 const style=node.ownerDocument.defaultView.getComputedStyle(node),bottom=(Number.parseFloat(style.paddingBottom)||0)+(Number.parseFloat(style.borderBottomWidth)||0);
 return cardHeaderSafeBounds(bounds,target,{left:header.offsetLeft,top:header.offsetTop,width:header.offsetWidth,height:header.offsetHeight,bottom},chrome);
}
