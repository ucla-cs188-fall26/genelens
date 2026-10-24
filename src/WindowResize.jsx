import React, {useRef, useLayoutEffect,useState,useMemo} from 'react';

// Resize presentation only. Pointer capture keeps resizing independent of the
// viewport's camera controls, and keyboard arrows provide the same operation.
export default function WindowResize({label, minWidth=240, minHeight=160, maxWidth=1200, onResize, anchoredRight=false, anchoredBottom=false,horizontalAnchor,verticalAnchor, resetKey, persistedWidth,persistedSize}) {
  const drag=useRef(null);
  const handle=useRef(null);
  const managedAnchors=useRef(new Map());
  const [handleAnchors,setHandleAnchors]=useState({right:anchoredRight,bottom:anchoredBottom});
  const previousReset=useRef(resetKey);
  const rememberedWidth=persistedSize?.width??persistedWidth,rememberedHeight=persistedSize?.height;
  const previousSaved=useRef({width:rememberedWidth,height:rememberedHeight});
  const owner=useMemo(()=>({}),[resetKey]),lifetime=useRef(null);
  useLayoutEffect(()=>{lifetime.current=owner;return()=>{if(lifetime.current===owner){cancelDrag();lifetime.current=null;}};},[owner]);
  function currentHandle(button){return lifetime.current===owner&&handle.current===button;}
  function cancelDrag(){
    const current=drag.current;if(!current)return;
    drag.current=null;
    if(handle.current===current.button&&current.button.parentElement===current.panel){
      for(const {property,value,priority} of current.styles){if(value==null||value==='')current.panel.style.removeProperty(property);else if(current.panel.style.setProperty)current.panel.style.setProperty(property,value,priority);else current.panel.style[property==='max-height'?'maxHeight':property]=value;}
      managedAnchors.current=new Map(current.anchors);
    }
    if(current.button.hasPointerCapture(current.id))current.button.releasePointerCapture(current.id);
  }
  useLayoutEffect(()=>{
    const button=handle.current,panel=button?.parentElement;if(!panel)return;
    const reset=!Object.is(previousReset.current,resetKey);previousReset.current=resetKey;
    const clear=()=>{for(const property of ['width','height','max-height'])panel.style.removeProperty(property);for(const property of ['left','top','bottom'])releaseAnchor(panel,property);};
    if(reset){drag.current=null;clear();}
    if(!drag.current&&(Number.isFinite(previousSaved.current.width)&&!Number.isFinite(rememberedWidth)||Number.isFinite(previousSaved.current.height)&&!Number.isFinite(rememberedHeight)))clear();
    previousSaved.current={width:rememberedWidth,height:rememberedHeight};
    let observedParent=null,observer=null;
    const bindParent=()=>{const parent=panel.offsetParent;if(parent===observedParent)return;if(observedParent)observer?.unobserve(observedParent);observedParent=parent;if(parent)observer?.observe(parent);};
    const restore=()=>{
      bindParent();
      const next={right:anchor(horizontalAnchor,panel,anchoredRight?'right':'left')==='right',bottom:anchor(verticalAnchor,panel,anchoredBottom?'bottom':'top')==='bottom'};
      setHandleAnchors(previous=>previous.right===next.right&&previous.bottom===next.bottom?previous:next);
      if(panel.tagName==='DETAILS'&&!panel.open){cancelDrag();clear();return;}
      if(drag.current||panel.getClientRects?.().length===0)return;
      if(!Number.isFinite(rememberedWidth)&&!Number.isFinite(rememberedHeight))return;
      const box=panel.getBoundingClientRect();apply(button,Number.isFinite(rememberedWidth)?rememberedWidth:box.width,Number.isFinite(rememberedHeight)?rememberedHeight:box.height,{width:Number.isFinite(rememberedWidth),height:Number.isFinite(rememberedHeight)});
    };
    restore();window.addEventListener('resize',restore);
    panel.addEventListener('toggle',restore);
    observer=typeof ResizeObserver==='function'?new ResizeObserver(restore):null;observedParent=null;bindParent();observer?.observe(panel);
    return()=>{window.removeEventListener('resize',restore);panel.removeEventListener('toggle',restore);observer?.disconnect();};
  },[resetKey,rememberedWidth,rememberedHeight,minWidth,minHeight,maxWidth,anchoredRight,anchoredBottom,horizontalAnchor,verticalAnchor]);
  function anchor(value,panel,fallback){const resolved=typeof value==='function'?value(panel):value;return ['left','right','top','bottom','center','adaptive'].includes(resolved)?resolved:fallback;}
  function ownAnchor(panel,property){if(!managedAnchors.current.has(property))managedAnchors.current.set(property,panel.style[property]);if(panel.style[property]!=='auto')panel.style[property]='auto';}
  function releaseAnchor(panel,property){if(!managedAnchors.current.has(property))return;const original=managedAnchors.current.get(property);managedAnchors.current.delete(property);if(panel.style[property]!=='auto')return;if(original)panel.style[property]=original;else panel.style.removeProperty(property);}
  function apply(button,width,height,write={width:true,height:true}) {
    const panel=button.parentElement;
    const horizontal=anchor(horizontalAnchor,panel,anchoredRight?'right':'left'),vertical=anchor(verticalAnchor,panel,anchoredBottom?'bottom':'top');
    // Anchor overrides affect geometry without necessarily resizing the element.
    // Measure the resolved position, not the previous responsive mode's box.
    if(write.height&&vertical==='bottom'){releaseAnchor(panel,'bottom');ownAnchor(panel,'top');}else{releaseAnchor(panel,'top');if(write.height&&vertical==='top')ownAnchor(panel,'bottom');else releaseAnchor(panel,'bottom');}
    if(write.width&&horizontal==='right')ownAnchor(panel,'left');else releaseAnchor(panel,'left');
    const box=panel.getBoundingClientRect();
    const parent=panel.offsetParent?.getBoundingClientRect();
    const left=parent?.width>0?Math.max(0,parent.left):0,right=parent?.width>0?Math.min(window.innerWidth,parent.right):window.innerWidth;
    const top=parent?.height>0?Math.max(0,parent.top):0,bottom=parent?.height>0?Math.min(window.innerHeight,parent.bottom):window.innerHeight;
    const centerX=(box.left+box.right)/2,centerY=(box.top+box.bottom)/2;
    const availableWidth=Math.max(0,horizontal==='adaptive'?right-left-16:horizontal==='center'?2*Math.min(centerX-left,right-centerX)-16:horizontal==='right'?box.right-left-8:right-box.left-8);
    const availableHeight=Math.max(0,vertical==='adaptive'?bottom-top-16:vertical==='center'?2*Math.min(centerY-top,bottom-centerY)-16:vertical==='bottom'?box.bottom-top-8:bottom-box.top-8);
    const next={width:Math.round(Math.min(Math.max(width,Math.min(minWidth,availableWidth)),maxWidth,availableWidth)),height:Math.round(Math.min(Math.max(height,Math.min(minHeight,availableHeight)),availableHeight))};
    if(write.width&&panel.style.width!==`${next.width}px`)panel.style.width=`${next.width}px`;if(write.height&&panel.style.height!==`${next.height}px`)panel.style.height=`${next.height}px`;
    if(panel.style.maxHeight!==`${Math.max(0,availableHeight)}px`)panel.style.maxHeight=`${Math.max(0,availableHeight)}px`;
    return next;
  }
  function finish(event) {
    const current=drag.current;if(!currentHandle(event.currentTarget)||!current||current.id!==event.pointerId)return;
    if(current.panel!==event.currentTarget.parentElement){cancelDrag();return;}
    drag.current=null;
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
    if(current.size)current.onResize?.(current.size);
  }
  return <button ref={handle} type="button" className={`window-resize${handleAnchors.right?' window-resize-left':''}${handleAnchors.bottom?' window-resize-top':''}`} aria-label={`Resize ${label}`} title="Drag to resize; arrow keys resize, Shift for larger steps" onClick={event=>event.stopPropagation()}
    onPointerDown={event=>{if(!currentHandle(event.currentTarget)||event.button!==0||drag.current)return;event.preventDefault();event.stopPropagation();const panel=event.currentTarget.parentElement,box=panel.getBoundingClientRect(),horizontal=anchor(horizontalAnchor,panel,anchoredRight?'right':'left'),vertical=anchor(verticalAnchor,panel,anchoredBottom?'bottom':'top');const styles=['width','height','max-height','left','top','bottom'].map(property=>({property,value:panel.style.getPropertyValue?.(property)??panel.style[property==='max-height'?'maxHeight':property],priority:panel.style.getPropertyPriority?.(property)??''}));drag.current={id:event.pointerId,button:event.currentTarget,panel,styles,anchors:new Map(managedAnchors.current),x:event.clientX,y:event.clientY,width:box.width,height:box.height,onResize,xFactor:horizontal==='right'?-1:horizontal==='center'?2:1,yFactor:vertical==='bottom'?-1:vertical==='center'?2:1};event.currentTarget.setPointerCapture(event.pointerId);}}
    onPointerMove={event=>{const current=drag.current;if(!currentHandle(event.currentTarget)||!current||current.id!==event.pointerId)return;if(current.panel!==event.currentTarget.parentElement){cancelDrag();return;}event.stopPropagation();current.size=apply(event.currentTarget,current.width+(event.clientX-current.x)*current.xFactor,current.height+(event.clientY-current.y)*current.yFactor);}}
    onPointerUp={finish} onPointerCancel={event=>{if(currentHandle(event.currentTarget)&&drag.current?.id===event.pointerId)cancelDrag();}} onLostPointerCapture={event=>{if(currentHandle(event.currentTarget)&&drag.current?.id===event.pointerId)cancelDrag();}}
    onKeyDown={event=>{if(!currentHandle(event.currentTarget)||drag.current||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.metaKey||event.ctrlKey||event.altKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopPropagation();const box=event.currentTarget.parentElement.getBoundingClientRect(),step=event.shiftKey?40:10;const size=apply(event.currentTarget,box.width+(event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0),box.height+(event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0));onResize?.(size);}}
  >↔</button>;
}
