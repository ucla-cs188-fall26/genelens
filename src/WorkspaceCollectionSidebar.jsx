import {automaticMotifPresentationColor,isGeneratedAutomaticMotifTrack,AUTOMATIC_MOTIF_OUTLINE} from '../shared/automatic-motif-presentation.js';
import {workspaceChoiceLabels} from '../shared/workspace-choice-labels.js';
import React,{useId,useMemo} from 'react';
import {useSettingsDestination,SettingsControl} from './settings-destination-context.js';
import {overlaySettingsSnapshot as readOverlaySettingsSnapshot} from '../shared/overlay-settings.js';
import {Layers,X,Plus,FilePlus,Download,ArrowUpRight} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import ReferenceSequencePicker from './ReferenceSequencePicker.jsx';
import EvidenceStatus from './EvidenceStatus.jsx';
import {ActionStatusText} from './ActionStatus.js';
import {TRACK_COLORS} from './SequenceTracks.jsx';
import {useImmersivePanelClearance} from './use-immersive-panel-clearance.js';

export default function WorkspaceCollectionSidebar({open,scrollRef,layout,workspaceId,workspaceName,workspaces,onRefreshList,onWorkspaceChange,online,actionStatus,statusIdentity,draftPending,busy,viewDirty,syncPaused,onClose,assembly,organisms,onOrganismChange,referenceSequences,referenceDisabled,referenceUnavailableReason,onReferenceRetry,onReferenceOpen,overlays,tracks,overlaySettingsSnapshot,onBrowseTracks,onToggleOverlay,evidenceKey,evidenceReadOnly,evidenceTracks,onEvidenceRetry,onEvidenceCancel,onScale,onSharedScale,scaleSettingsCatalog,onNew,onExport}) {
  const destination=useSettingsDestination('settings.layers');
  const workspaceLabels=useMemo(()=>workspaceChoiceLabels(workspaces),[workspaces]);
  const assemblyDescriptionId=useId();
  const panelRef=useImmersivePanelClearance(scrollRef,{enabled:open&&layout==='immersive'});
  const overlayRows=overlaySettingsSnapshot?.rows||readOverlaySettingsSnapshot(workspaceId,{overlays,tracks}).rows;
  return (
        <aside className={"sidebar " + (open ? "open" : "")} hidden={!open} ref={panelRef} data-ordinary-surface="collection">
          <WindowResize label="scene collection" resetKey={layout}/>
          <div className="workspace-picker">
            <span className="eyebrow">WORKSPACE</span>
            <select
              aria-label="Select workspace"
              value={workspaceId}
              onFocus={onRefreshList}
              onChange={onWorkspaceChange}
            >
              {!workspaces.some((w) => w.id === workspaceId) && (
                <option value={workspaceId}>{workspaceName}</option>
              )}
              {workspaces.map((w,index) => (
                <option key={w.id} value={w.id}>
                  {workspaceLabels[index]}
                </option>
              ))}
            </select>
            <div className="collection-status">
              <span className={"status-dot " + (!online ? "offline" : "")} />
              <ActionStatusText store={actionStatus} identity={statusIdentity} draftPending={draftPending} busy={busy} viewDirtyRef={viewDirty} online={online} syncPaused={syncPaused}/>
            </div>
          </div>
          <div className="panel-header"><h3><Layers size={14} /> Scene collection</h3><button aria-label="Close workspace controls" onClick={onClose}><X size={14} /></button></div>
          <div className="sidebar-section">
            <div className="sidebar-heading">
              <span className="eyebrow">Reference assembly</span>
            </div>
            <select
              aria-label="Select reference assembly"
              aria-describedby={assemblyDescriptionId}
              value={assembly}
              onChange={(e) => onOrganismChange(e.target.value)}
            >
              {assembly === "custom" && (
                <option value="custom">Custom DNA</option>
              )}
              {organisms.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · {o.assembly}
                </option>
              ))}
            </select>
            <small id={assemblyDescriptionId}>{assembly==='custom'?'Choose a reference assembly to browse; working DNA stays in its workspace.':'Changes the browsed reference assembly; working DNA stays in its workspace.'}</small>
            <small>
              {organisms.find((o) => o.id === assembly)?.scientific ||
                "User-created sequence"}
            </small>
          </div>
          <ReferenceSequencePicker key={assembly} assembly={assembly} sequences={referenceSequences} disabled={referenceDisabled} onOpen={onReferenceOpen} unavailableReason={referenceUnavailableReason||(assembly==='custom'?'Reference sequence browsing is unavailable for custom DNA.':undefined)} onRetry={onReferenceRetry}/>
          <div className="sidebar-section">
            <div className="sidebar-heading">
              <span className="eyebrow" ref={destination.headingRef} tabIndex={-1} data-settings-destination="settings.layers">ANNOTATION LAYERS</span>
              <button ref={destination.fieldRef} aria-label="Add UCSC track" onClick={onBrowseTracks}>
                <Plus size={15} />
              </button>
            </div>
            {Object.entries(overlays).map(([key, enabled]) => {
              const track = tracks.find((t) => t.id === key),
                label =
                  track?.label ||
                  {
                    genes: "Genes & transcripts",
                    acetylation: "Histone acetylation",
                    methylation: "Methylation probe locations",
                    crispr: "CRISPR guide designs",
                    conservation: "Conservation",
                  }[key] ||
                  key;
              const setting=overlayRows.find(row=>row.key===key);
              const button=(
                <button
                  key={key}
                  className="layer-toggle"
                  aria-pressed={enabled}
                  onClick={() => onToggleOverlay(key, enabled)}
                >
                  <span
                    className="layer-color"
                    style={{
                      background:
                        automaticMotifPresentationColor(track,TRACK_COLORS[track?.kind || key] || TRACK_COLORS.custom),
                      boxShadow:isGeneratedAutomaticMotifTrack(track)?`inset 0 0 0 1px ${AUTOMATIC_MOTIF_OUTLINE}`:undefined,
                    }}
                  />
                  <span>{label}</span>
                  <span className={"toggle " + (enabled ? "on" : "")} />
                </button>
              );
              return setting?.id?<SettingsControl key={key} id={setting.id} ready={open} unavailableReason={setting.unavailableReason||'This saved overlay target is unavailable.'}>{button}</SettingsControl>:button;
            })}
            <button className="text-button add-track" onClick={onBrowseTracks}>
              <Plus size={13} /> Add UCSC data track
            </button>
            <small>
              Track availability depends on the assembly and selected interval.
            </small>
          </div>
          <div className="sidebar-bottom">
            <EvidenceStatus key={evidenceKey} readOnly={evidenceReadOnly} tracks={evidenceTracks} onRetry={onEvidenceRetry} onCancel={onEvidenceCancel} onScale={onScale} onSharedScale={onSharedScale} scaleSettingsCatalog={scaleSettingsCatalog}/>
            <button onClick={onNew}>
              <FilePlus size={17} />
              Create DNA from scratch
            </button>
            <button
              onClick={onExport}
            >
              <Download size={17} />
              Export workspace
            </button>
            <div className="source-note">
              <span className="status-dot" />
              Reference data provider: UCSC Genome Browser
              <br />
              <a
                href="https://genome.ucsc.edu/goldenPath/help/api.html"
                target="_blank"
                rel="noreferrer"
              >
                Data & coordinate reference <ArrowUpRight size={11} />
              </a>
            </div>
          </div>
        </aside>
  );
}
