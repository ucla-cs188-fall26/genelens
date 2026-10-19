import React from 'react';
import {Dna,Eye,EyeOff,ChevronLeft,ChevronRight,Minus,Plus,RotateCcw} from 'lucide-react';
import {StudioToolShelf} from './StudioChrome.jsx';

export default function WorkspaceViewportToolbar({shelfOrder,shelfDensity,busy,mode,onMode,onDock,dockOpen,onLayers,onProperties,propertiesOpen,onHistory,onFrame,tracksVisible,graphicsLost,onToggleTracks,navigationDisabled,onPanLeft,onPanRight,onZoom,spanLabel,onResetHeadOn}) {
  return <>
    <StudioToolShelf order={shelfOrder} density={shelfDensity} busy={busy} mode={mode} onMode={onMode}
      onDock={onDock} dockOpen={dockOpen} onLayers={onLayers} onProperties={onProperties} propertiesOpen={propertiesOpen} onHistory={onHistory} onFrame={onFrame}/>
    <div className="viewer-toolbar">
      <div className="viewer-tabs">
        <span className="active"><Dna size={16}/>3D genome workspace</span>
        <span className="viewport-interaction-mode">{mode==='select'?'Selecting DNA · base snap':mode==='draw'?'Free-form annotation':'Object Mode'}</span>
        <button aria-pressed={tracksVisible} disabled={graphicsLost} title={graphicsLost?'Tracks remain available during graphics recovery.':undefined} onClick={onToggleTracks}>
          {tracksVisible?<Eye size={15}/>:<EyeOff size={15}/>}2D tracks
        </button>
      </div>
      <div className="viewer-tools">
        <button aria-label="Pan left" disabled={navigationDisabled} onClick={onPanLeft}><ChevronLeft size={15}/></button>
        <button aria-label="Pan right" disabled={navigationDisabled} onClick={onPanRight}><ChevronRight size={15}/></button>
        <span className="divider"/>
        <button aria-label="Zoom out" disabled={navigationDisabled} onClick={()=>onZoom(2)}><Minus size={15}/></button>
        <span className="zoom-level">{spanLabel}</span>
        <button aria-label="Zoom in" disabled={navigationDisabled} onClick={()=>onZoom(.5)}><Plus size={15}/></button>
        <button title="Reset to head-on view (keep locus and zoom)" aria-label="Reset to head-on view" onClick={onResetHeadOn}><RotateCcw size={14}/></button>
      </div>
    </div>
  </>;
}
