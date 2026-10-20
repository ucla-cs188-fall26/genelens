import React from "react";
import { MousePointer2, Move3d, Scissors, Layers, Settings2, History, Maximize2, X, Search, Tag, Pencil, MapPin, Highlighter, Type } from "lucide-react";

export function StudioMenu({ label, children }) {
  return <details className="studio-menu">
    <summary data-follow-presentation>{label}</summary>
    <div className="studio-popover" role="group" aria-label={`${label} menu`}
      onClick={event => { if (event.target.closest("button")) event.currentTarget.parentElement.open = false; }}>
      {children}
    </div>
  </details>;
}

export const shelfLabels=['Orbit molecule','Select DNA in 3D','Pin between bases','Highlight interval','Anchored text','Free-form annotation','Toggle sequence dock','Workspace controls','Toggle properties','Open history timeline','Frame opened DNA'];
export function StudioToolShelf({ mode, onMode, onDock, onLayers, onProperties, onHistory, onFrame, dockOpen, propertiesOpen, busy, order=[], density='comfortable' }) {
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
  const ordered=[...tools].sort((a,b)=>{const rank=label=>order.includes(label)?order.indexOf(label):order.length+shelfLabels.indexOf(label);return rank(a[0])-rank(b[0]);});
  return <div className="studio-toolrail" data-density={density} role="toolbar" aria-label="Viewport tools">
    {ordered.map(([label, Icon, callback, active]) => <button key={label} type="button" title={label}
      draggable={label === "Pin between bases"} onDragStart={event => { if (label === "Pin between bases") { event.dataTransfer.setData("application/x-biolens-tool", "pin"); onMode("pin"); } }}
      aria-label={label} aria-pressed={active} disabled={busy && ["Select DNA in 3D", "Free-form annotation", "Pin between bases", "Highlight interval", "Anchored text"].includes(label)} className={active ? "active" : ""} onClick={callback}>
      <Icon size={18} />
      {label === "Select DNA in 3D" && <span className="sr-only">{active ? "Selecting DNA" : "Select DNA"}</span>}
    </button>)}
  </div>;
}

export function StudioContextMenu({ position, onClose, onFrame, onSelect, onEdit, onAnnotate, onProperties, onSearch }) {
  if (!position) return null;
  return <div className="viewport-context-menu" role="menu" aria-label="Viewport context menu"
    style={{ left: Math.min(position.x, window.innerWidth - 232), top: Math.min(position.y, window.innerHeight - 280) }}>
    <div className="context-menu-heading">GENOME VIEWPORT<button aria-label="Close context menu" onClick={onClose}><X size={13} /></button></div>
    {[
      ["Frame opened DNA", Maximize2, onFrame, "Home"],
      ["Select bases", MousePointer2, onSelect, ""],
      ["Edit sequence", Scissors, onEdit, ""],
      ["Annotate selection", Tag, onAnnotate, ""],
      ["Properties", Settings2, onProperties, "N"],
      ["Find gene or location", Search, onSearch, "F3"],
    ].map(([label, Icon, callback, shortcut]) => <button role="menuitem" key={label}
      onClick={() => { callback(); onClose(); }}><Icon size={15} /><span>{label}</span><kbd>{shortcut}</kbd></button>)}
    <small>Right-click for actions · right-drag to pan</small>
  </div>;
}
