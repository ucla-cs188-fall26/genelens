import React, {useRef, useLayoutEffect} from 'react';

// Resize presentation only. Pointer capture keeps resizing independent of the
// viewport's camera controls, and keyboard arrows provide the same operation.
export default function WindowResize({label, minWidth=240, minHeight=160, maxWidth=1200, onResize, anchoredRight=false, anchoredBottom=false, resetKey, persistedWidth,persistedSize}) {
  const drag=useRef(null);
  const handle=useRef(null);
  const previousReset=useRef(resetKey);
  const rememberedWidth=persistedSize?.width??persistedWidth,rememberedHeight=persistedSize?.height;
  const previousSaved=useRef({width:rememberedWidth,height:rememberedHeight});
  useLayoutEffect(()=>{
    const button=handle.current,panel=button?.parentElement;if(!panel)return;
    const reset=!Object.is(previousReset.current,resetKey);previousReset.current=resetKey;
    const clear=()=>{for(const property of ['width','height','bottom','left','top','max-height'])panel.style.removeProperty(property);};
    if(reset){drag.current=null;clear();}
    if(!drag.current&&(Number.isFinite(previousSaved.current.width)&&!Number.isFinite(rememberedWidth)||Number.isFinite(previousSaved.current.height)&&!Number.isFinite(rememberedHeight)))clear();
    previousSaved.current={width:rememberedWidth,height:rememberedHeight};
    const restore=()=>{
      if(panel.tagName==='DETAILS'&&!panel.open){drag.current=null;clear();return;}
      if(drag.current||panel.getClientRects?.().length===0)return;
      if(!Number.isFinite(rememberedWidth)&&!Number.isFinite(rememberedHeight))return;
      const box=panel.getBoundingClientRect();apply(button,Number.isFinite(rememberedWidth)?rememberedWidth:box.width,Number.isFinite(rememberedHeight)?rememberedHeight:box.height,{width:Number.isFinite(rememberedWidth),height:Number.isFinite(rememberedHeight)});
    };
    restore();window.addEventListener('resize',restore);
    panel.addEventListener('toggle',restore);
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(restore):null;if(panel.offsetParent)observer?.observe(panel.offsetParent);observer?.observe(panel);
    return()=>{window.removeEventListener('resize',restore);panel.removeEventListener('toggle',restore);observer?.disconnect();};
  },[resetKey,rememberedWidth,rememberedHeight,minWidth,minHeight,maxWidth,anchoredRight,anchoredBottom]);
  function apply(button,width,height,write={width:true,height:true}) {
    const panel=button.parentElement;
    const box=panel.getBoundingClientRect();
    const parent=panel.offsetParent?.getBoundingClientRect();
    const left=parent?.width>0?Math.max(0,parent.left):0,right=parent?.width>0?Math.min(window.innerWidth,parent.right):window.innerWidth;
    const top=parent?.height>0?Math.max(0,parent.top):0,bottom=parent?.height>0?Math.min(window.innerHeight,parent.bottom):window.innerHeight;
    const availableWidth=Math.max(0,anchoredRight?box.right-left-8:right-box.left-8);
    const availableHeight=Math.max(0,anchoredBottom?box.bottom-top-8:bottom-box.top-8);
    const next={width:Math.round(Math.min(Math.max(width,Math.min(minWidth,availableWidth)),maxWidth,availableWidth)),height:Math.round(Math.min(Math.max(height,Math.min(minHeight,availableHeight)),availableHeight))};
    if(write.width&&panel.style.width!==`${next.width}px`)panel.style.width=`${next.width}px`;if(write.height&&panel.style.height!==`${next.height}px`)panel.style.height=`${next.height}px`;
    if(panel.style.maxHeight!==`${Math.max(0,availableHeight)}px`)panel.style.maxHeight=`${Math.max(0,availableHeight)}px`;
    if(anchoredBottom){if(panel.style.top!=='auto')panel.style.top='auto';}else if(panel.style.bottom!=='auto')panel.style.bottom='auto';
    if(anchoredRight&&panel.style.left!=='auto')panel.style.left='auto';
    return next;
  }
  function finish(event) {
    const current=drag.current;if(!current||current.id!==event.pointerId)return;
    drag.current=null;
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
    if(current.size)current.onResize?.(current.size);
  }
  return <button ref={handle} type="button" className={`window-resize${anchoredRight?' window-resize-left':''}${anchoredBottom?' window-resize-top':''}`} aria-label={`Resize ${label}`} title="Drag to resize; arrow keys resize, Shift for larger steps" onClick={event=>event.stopPropagation()}
    onPointerDown={event=>{if(event.button!==0||drag.current)return;event.preventDefault();event.stopPropagation();const box=event.currentTarget.parentElement.getBoundingClientRect();drag.current={id:event.pointerId,x:event.clientX,y:event.clientY,width:box.width,height:box.height,onResize};event.currentTarget.setPointerCapture(event.pointerId);}}
    onPointerMove={event=>{const current=drag.current;if(!current||current.id!==event.pointerId)return;event.stopPropagation();current.size=apply(event.currentTarget,current.width+(event.clientX-current.x)*(anchoredRight?-1:1),current.height+(event.clientY-current.y)*(anchoredBottom?-1:1));}}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
    onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();event.stopPropagation();const box=event.currentTarget.parentElement.getBoundingClientRect(),step=event.shiftKey?40:10;const size=apply(event.currentTarget,box.width+(event.key==='ArrowRight'?step:event.key==='ArrowLeft'?-step:0),box.height+(event.key==='ArrowDown'?step:event.key==='ArrowUp'?-step:0));onResize?.(size);}}
  >↔</button>;
}
