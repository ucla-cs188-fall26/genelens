import {beginPinToolDrag,endPinToolDrag} from './pin-tool-drag.js';
import React,{useId} from "react";
import {arrangementShelf} from '../shared/arrangement-shelf.js';
import {useContextMenuPresentation} from './use-context-menu-presentation.js';
import { MousePointer2, Move3d, Scissors, Layers, Settings2, History, Maximize2, X, Search, Tag, Pencil, MapPin, Highlighter, Type } from "lucide-react";

export function StudioMenu({ label, children, elementRef, onToggle }) {
  return <details className="studio-menu" ref={elementRef} onToggle={onToggle}>
    <summary data-follow-presentation>{label}</summary>
    <div className="studio-popover" role="group" aria-label={`${label} menu`}
      onClick={event => { if (event.target.closest("button")) event.currentTarget.parentElement.open = false; }}>
      {children}
    </div>
  </details>;
}

export const shelfLabels=arrangementShelf.map(item=>item.label);
export function StudioToolShelf({ mode, onMode, onDock, onLayers, onProperties, onHistory, onFrame, dockOpen, propertiesOpen, busy, pinToolDragOwner, order=[], density='comfortable',visibleToolIds }) {
  const tools = [
    ["Orbit molecule", Move3d, () => onMode("orbit"), mode === "orbit"],
    ["Select DNA in 3D", MousePointer2, () => onMode(mode === "select" ? "orbit" : "select"), mode === "select"],
    ["Pin between bases", MapPin, () => onMode(mode === "pin" ? "orbit" : "pin"), mode === "pin"],
    ["Highlight interval", Highlighter, () => onMode(mode === "highlight" ? "orbit" : "highlight"), mode === "highlight"],
    ["Anchored text", Type, () => onMode(mode === "text" ? "orbit" : "text"), mode === "text"],
    ["Free-form annotation", Pencil, () => onMode(mode === "draw" ? "orbit" : "draw"), mode === "draw"],
    ["Toggle sequence dock", Scissors, onDock, dockOpen],
    ["Workspace controls", Layers, onLayers, false],
    ["Toggle properties", Settings2, onProperties, propertiesOpen],
    ["Open history timeline", History, onHistory, false],
    ["Frame opened DNA", Maximize2, onFrame, false],
  ];
  const shown=visibleToolIds===undefined?tools:tools.filter(([label])=>Array.isArray(visibleToolIds)&&visibleToolIds.includes(arrangementShelf.find(item=>item.label===label)?.id));
  const ordered=[...shown].sort((a,b)=>{const rank=label=>order.includes(label)?order.indexOf(label):order.length+shelfLabels.indexOf(label);return rank(a[0])-rank(b[0]);});
  if(!ordered.length)return null;
  return <div className="studio-toolrail" data-density={density} role="toolbar" aria-label="Viewport tools">
    {ordered.map(([label, Icon, callback, active]) => <button key={label} type="button" data-tooltip={label === "Orbit molecule" ? "Rotate DNA — drag the viewport" : label}
      draggable={label === "Pin between bases"} onDragStart={event => { if (label === "Pin between bases") { if(beginPinToolDrag(pinToolDragOwner,event.dataTransfer))onMode("pin");else event.preventDefault?.(); } }}
      onDragEnd={endPinToolDrag} aria-label={label} aria-pressed={active} disabled={busy && ["Select DNA in 3D", "Free-form annotation", "Pin between bases", "Highlight interval", "Anchored text"].includes(label)} className={active ? "active" : ""} onClick={callback}>
      <Icon size={18} />
      {label === "Select DNA in 3D" && <span className="sr-only">{active ? "Selecting DNA" : "Select DNA"}</span>}
    </button>)}
  </div>;
}

export function StudioContextMenu({ position, onClose, onFrame, onSelect, onEdit, onAnnotate, onHighlightClicks, onProperties, onSearch,scope,rootRef,readAction,onTab }) {
  const reasonPrefix=useId(),keys=['frame','select','edit','annotate','properties','search',...(typeof onHighlightClicks==='function'?['highlightClicks']:[])];
  const actions=[
    ["Frame opened DNA", Maximize2, onFrame, "Home"],
    ["Select bases", MousePointer2, onSelect, ""],
    ["Edit sequence", Scissors, onEdit, ""],
    ["Annotate selection", Tag, onAnnotate, ""],
    ["Properties", Settings2, onProperties, "N"],
    ["Find gene or location", Search, onSearch, "F3"],
    ...(typeof onHighlightClicks==='function'?[["Highlight by two clicks",Tag,onHighlightClicks,""]]:[]),
  ];
  const availability=keys.map(key=>{if(readAction===undefined)return {enabled:true};try{const value=readAction(key);return value?.enabled===true?value:{enabled:false,disabledReason:value?.disabledReason||'This action is unavailable in the current workspace.'};}catch{return {enabled:false,disabledReason:'This action is unavailable in the current workspace.'};}});
  const menu=useContextMenuPresentation({position,scope,rootRef,onClose,onTab,labels:['Close context menu',...actions.map(([label])=>label)],callbacks:[null,...actions.map(([, ,callback])=>callback)],actionKeys:[null,...keys],readAction});
  if (!position) return null;
  return <div className="viewport-context-menu" role="menu" aria-label="Viewport context menu"
    ref={menu.menuRef} onKeyDown={menu.onKeyDown} style={menu.style}>
    <div className="context-menu-heading" role="presentation">GENOME VIEWPORT<button role="menuitem" ref={menu.items[0]} tabIndex={menu.activeIndex===0?0:-1} aria-label="Close context menu" onClick={()=>menu.invoke(0)}><X size={13} /></button></div>
    {actions.map(([label, Icon,, shortcut],index) => <React.Fragment key={label}><button role="menuitem" ref={menu.items[index+1]} tabIndex={menu.activeIndex===index+1?0:-1}
      aria-disabled={!availability[index].enabled||undefined} aria-describedby={!availability[index].enabled?`${reasonPrefix}-${keys[index]}`:undefined}
      onClick={() => menu.invoke(index+1)}><Icon size={15} /><span>{label}</span><kbd>{shortcut}</kbd></button>
      {!availability[index].enabled&&<small id={`${reasonPrefix}-${keys[index]}`}>{availability[index].disabledReason}</small>}</React.Fragment>)}
    <small>Right-click for actions · right-drag to pan</small>
  </div>;
}
