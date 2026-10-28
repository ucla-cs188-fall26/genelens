import React,{useLayoutEffect,useRef,useState} from 'react';
/** Local staged presentation only. Absolute content in a zero-height anchor
 * keeps the panel's prior dimensions untouched until explicit Apply. */
export default function WindowSizeEntry({entry,onApply,onClose,maxWidth}){
 const [width,setWidth]=useState(String(Math.round(entry.width))),[height,setHeight]=useState(String(Math.round(entry.height))),[position,setPosition]=useState(null),[message,setMessage]=useState('');
 const anchor=useRef(null),surface=useRef(null),first=useRef(null);
 const valid=raw=>/^[1-9]\d*$/.test(raw)&&Number.isSafeInteger(Number(raw));
 const ready=valid(width)&&valid(height);
 const [fitted,setFitted]=useState(null);
 useLayoutEffect(()=>{const next=ready&&entry.isCurrent()?entry.fit(Number(width),Number(height)):null;setFitted(previous=>previous?.width===next?.width&&previous?.height===next?.height?previous:next);},[entry,width,height,ready,position]);
 const commit=()=>{if(!entry.isCurrent()||!ready||!fitted)return;const current=entry.fit(Number(width),Number(height));if(current.width!==fitted.width||current.height!==fitted.height){setFitted(current);setMessage('Available area changed. Review the updated fitted dimensions and Apply again.');return;}onApply(Number(width),Number(height));};
 useLayoutEffect(()=>{
  const node=surface.current,origin=anchor.current,button=entry.button,panel=entry.panel,doc=node?.ownerDocument??button?.ownerDocument??globalThis.document,view=doc?.defaultView??globalThis.window;
  if(!node||!origin||!entry.isCurrent())return;
  entry.surface=node;
  const measure=()=>{
   if(!entry.isCurrent())return;const panelRect=panel.getBoundingClientRect(),anchorRect=origin.getBoundingClientRect?.()??panelRect,buttonRect=button.getBoundingClientRect?.()??panelRect;
   const left=Math.max(8,panelRect.left+8),right=Math.min(view.innerWidth-8,panelRect.right-8),top=Math.max(8,panelRect.top+8),bottom=Math.min(view.innerHeight-8,panelRect.bottom-8),availableWidth=Math.max(0,right-left),availableHeight=Math.max(0,bottom-top),width=Math.min(280,availableWidth),bounds=node.getBoundingClientRect?.(),height=Math.min(bounds?.height??240,availableHeight);
   const next={left:Math.max(left,Math.min(right-width,buttonRect.right-width))-anchorRect.left,top:Math.max(top,Math.min(bottom-height,buttonRect.bottom+4))-anchorRect.top,width,maxHeight:availableHeight};
   setPosition(previous=>previous&&Object.keys(next).every(key=>Object.is(previous[key],next[key]))?previous:next);
  };
  measure();first.current?.focus?.({preventScroll:true});
  const outside=event=>{if(entry.isCurrent()&&!node.contains?.(event.target)&&event.target!==button)onClose(false);};
  doc?.addEventListener?.('pointerdown',outside,true);view?.addEventListener?.('resize',measure);panel.addEventListener?.('scroll',measure,{passive:true});
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;observer?.observe(node);observer?.observe(panel);
  return()=>{if(entry.surface===node)entry.surface=null;doc?.removeEventListener?.('pointerdown',outside,true);view?.removeEventListener?.('resize',measure);panel.removeEventListener?.('scroll',measure);observer?.disconnect();};
 },[entry]);
 return <div ref={anchor} style={{position:'relative',height:0,minHeight:0,margin:0,padding:0}}><section ref={surface} className="window-size-entry" role="dialog" aria-modal="false" aria-label={`Size ${entry.label}`} data-genome-input-owner="true" style={{position:'absolute',zIndex:30,boxSizing:'border-box',left:position?.left??0,top:position?.top??0,width:position?.width??'100%',maxWidth:'100vw',maxHeight:position?.maxHeight??'60vh',overflow:'auto',overscrollBehavior:'contain',padding:12,background:'var(--panel-surface,#303238)',color:'var(--panel-text,#e4e9f0)',border:'1px solid var(--panel-border,#636a77)',borderRadius:6}} onPointerDown={event=>event.stopPropagation()} onWheel={event=>event.stopPropagation()} onKeyDown={event=>{
  if(event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose(true);}else if(event.key==='Enter'&&event.target?.tagName==='INPUT'){event.preventDefault();event.stopPropagation();if(ready)commit();else setMessage('Finish both whole-number dimensions before applying.');}
 }}>
  <strong>Size {entry.label}</strong><p style={{margin:'6px 0'}}>Changes apply only when you choose Apply size. Requested dimensions are fitted to the available area.</p>
  <label style={{display:'block'}}>Width (pixels)<input ref={first} aria-label="Resize width (pixels)" type="text" inputMode="numeric" value={width} aria-invalid={!valid(width)||undefined} style={{width:'100%',boxSizing:'border-box'}} onChange={event=>{if(entry.isCurrent()){setWidth(event.target.value);setMessage('');}}}/></label>
  <label style={{display:'block'}}>Height (pixels)<input aria-label="Resize height (pixels)" type="text" inputMode="numeric" value={height} aria-invalid={!valid(height)||undefined} style={{width:'100%',boxSizing:'border-box'}} onChange={event=>{if(entry.isCurrent()){setHeight(event.target.value);setMessage('');}}}/></label>
  {fitted&&<p role="status" aria-label="Fitted size preview">Requested {width} by {height} pixels; Apply fits to {fitted.width} by {fitted.height} pixels.</p>}{!ready&&<p role="status">Enter positive whole-number dimensions.</p>}{message&&<p role="status">{message}</p>}
  <div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}><button type="button" disabled={!ready} onClick={commit} style={{minWidth:44,minHeight:44}}>Apply size</button><button type="button" aria-label="Cancel size entry" onClick={()=>onClose(true)} style={{minWidth:44,minHeight:44}}>Cancel</button></div>
 </section></div>;
}
