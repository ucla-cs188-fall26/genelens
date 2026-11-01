import React from 'react';
import {Dna,Eye,EyeOff,ChevronLeft,ChevronRight,Minus,Plus,RotateCcw} from 'lucide-react';
import {StudioToolShelf} from './StudioChrome.jsx';
import {sceneToolLabel} from '../shared/scene-tool-label.js';
import {SettingsControl,SettingsUnavailableTargets,SettingsAvailabilityGroup} from './settings-destination-context.js';

export default function WorkspaceViewportToolbar({shelfOrder,shelfDensity,visibleToolIds,shelfOnly=false,busy,pinToolDragOwner,mode,onMode,onDock,dockOpen,onLayers,onProperties,propertiesOpen,onHistory,onFrame,tracksVisible,graphicsLost,onToggleTracks,navigationDisabled,onPanLeft,onPanRight,onZoom,spanLabel,onResetHeadOn,metadataAssembly,metadataStatus,metadataKnownSizes=false,metadataMessage,onRetryMetadata,onMetadataDetails}) {
  return <>
    <StudioToolShelf order={shelfOrder} density={shelfDensity} {...(visibleToolIds===undefined?{}:{visibleToolIds})} busy={busy} pinToolDragOwner={pinToolDragOwner} mode={mode} onMode={onMode}
      onDock={onDock} dockOpen={dockOpen} onLayers={onLayers} onProperties={onProperties} propertiesOpen={propertiesOpen} onHistory={onHistory} onFrame={onFrame}/>
    {!shelfOnly&&<div className={'viewer-toolbar'+(metadataStatus&&metadataStatus!=='ready'?' has-metadata-status':'')}>
      {metadataStatus&&metadataStatus!=='ready'&&<div className="chromosome-metadata-status" role="status" aria-label="Chromosome metadata">
        <span className="chromosome-metadata-badge" aria-hidden="true">{metadataAssembly}: {metadataStatus==='pending'?(metadataKnownSizes?'refreshing sizes':'loading sizes'):(metadataKnownSizes?'refresh failed':'sizes unavailable')}</span>
        <span className="chromosome-metadata-full-message">{metadataMessage}</span>
        <SettingsControl id="settings.navigation.metadata.retry" unavailableReason="Chromosome metadata is already being read; wait for that request to settle."><button type="button" disabled={metadataStatus==='pending'} onClick={onRetryMetadata}>Retry chromosome metadata</button></SettingsControl>
        <SettingsControl id="settings.navigation.metadata.details"><button type="button" onClick={onMetadataDetails}>Metadata details</button></SettingsControl>
      </div>}
      <SettingsUnavailableTargets ids={['settings.navigation.metadata.retry','settings.navigation.metadata.details']} available={!!metadataStatus&&metadataStatus!=='ready'} reason="Metadata controls appear while chromosome metadata is pending or failed. No metadata read was started by arrival."/>
      <div className="viewer-tabs">
        <span className="active"><Dna size={16}/>3D genome workspace</span>
        <span className="viewport-interaction-mode">{sceneToolLabel(mode)}</span>
        <SettingsControl id="settings.navigation.tracks" unavailableReason="Tracks remain available during graphics recovery; this visibility toggle is unavailable."><button aria-pressed={tracksVisible} disabled={graphicsLost} title={graphicsLost?'Tracks remain available during graphics recovery.':undefined} onClick={onToggleTracks}>
          {tracksVisible?<Eye size={15}/>:<EyeOff size={15}/>}2D tracks
        </button></SettingsControl>
      </div>
      <div className="viewer-tools">
        <SettingsAvailabilityGroup active={navigationDisabled} reason="This navigation control is unavailable in the current replay context." summary="Toolbar pan and zoom controls are unavailable during replay.">
        <SettingsControl id="settings.navigation.pan-left" unavailableReason="This navigation control is unavailable in the current replay context."><button aria-label="Pan left" disabled={navigationDisabled} onClick={onPanLeft}><ChevronLeft size={15}/></button></SettingsControl>
        <SettingsControl id="settings.navigation.pan-right" unavailableReason="This navigation control is unavailable in the current replay context."><button aria-label="Pan right" disabled={navigationDisabled} onClick={onPanRight}><ChevronRight size={15}/></button></SettingsControl>
        <span className="divider"/>
        <SettingsControl id="settings.navigation.zoom-out" unavailableReason="This navigation control is unavailable in the current replay context."><button aria-label="Zoom out" disabled={navigationDisabled} onClick={()=>onZoom(2)}><Minus size={15}/></button></SettingsControl>
        <span className="zoom-level">{spanLabel}</span>
        <SettingsControl id="settings.navigation.zoom-in" unavailableReason="This navigation control is unavailable in the current replay context."><button aria-label="Zoom in" disabled={navigationDisabled} onClick={()=>onZoom(.5)}><Plus size={15}/></button></SettingsControl>
        <SettingsControl id="settings.navigation.head-on"><button title="Reset to head-on view (keep locus and zoom)" aria-label="Reset to head-on view" onClick={onResetHeadOn}><RotateCcw size={14}/></button></SettingsControl>
        </SettingsAvailabilityGroup>
      </div>
    </div>}
  </>;
}
