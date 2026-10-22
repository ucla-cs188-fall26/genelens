import React from 'react';
import {FilePlus,Layers,Download,Dna,Scissors,Settings2,History,Maximize2,RotateCcw,MousePointer2,Tag} from 'lucide-react';
import {StudioMenu} from './StudioChrome.jsx';

export default function WorkspaceMenubar({replaying,conflictCount,peers,userId,activeStrand,theme,reducedMotion,nav,busy,onNew,onOpenControls,onImport,onCopy,onExportWorkspace,onExportFasta,onExportAnnotations,onExportVcf,onEditDNA,onUndo,onConflicts,onAdvancedEditor,onActivatePanel,onFollow,onRequestLayout,onCommands,onArrange,onFrame,onResetHeadOn,onToggleProperties,onToggleDock,onToggleCollection,onReverseComplement,onToggleTheme,onToggleMotion,onConventional,onImmersive,onFeatures,onToggleAutomatic,onSelect,onChooseTool,onAnnotations,onTutorial,onHints}) {
  return (
        <div className="studio-menubar">
          <StudioMenu label="File">
            <button onClick={onNew}><FilePlus size={14} />New DNA workspace</button>
            <button onClick={onOpenControls}><Layers size={14} />Open workspace controls</button>
            <button onClick={onImport}><FilePlus size={14} />Import sequence, tracks or project</button>
            <button onClick={onCopy}>Create my copy</button>
            <button onClick={onExportWorkspace}><Download size={14} />Export workspace</button>
            <button title={!replaying ? 'Export the saved working construct; excludes reference browsing and unsaved editor drafts.' : 'Export the working construct at the selected historical snapshot.'} onClick={onExportFasta}><Dna size={14} />Export DNA FASTA</button>
            <button title="Export saved project and reference interval annotations at the current document or selected historical snapshot, independent of reference browsing." onClick={onExportAnnotations}><Download size={14} />Export interval annotations (mapped BED)</button>
            <button title="Saved working construct or selected historical snapshot: one complex allele for a verified linear reference window; no inferred genotype. Unmapped/rearranged or ambiguous DNA is rejected." onClick={onExportVcf}>Export compatible difference (VCF)</button>
          </StudioMenu>
          <StudioMenu label="Edit">
            <button onClick={onEditDNA}><Scissors size={14} />Edit DNA directly</button>
            <button onClick={()=>onUndo(false)}>Undo my last change <kbd>Ctrl Z</kbd></button>
            <button onClick={()=>onUndo(true)}>Redo my change <kbd>Ctrl Shift Z</kbd></button>
            <button onClick={onConflicts}>Review edit conflicts ({conflictCount})</button>
            <button onClick={onAdvancedEditor}><Settings2 size={14} />Advanced range editor</button>
            <button onClick={()=>onActivatePanel("history")}><History size={14} />History & replay</button>
          </StudioMenu>
          <StudioMenu label="View">
            {peers.filter(peer=>peer.user.id!==userId).map(peer=><button key={peer.connectionId||peer.user.id} data-follow-command onClick={()=>onFollow(peer.user.id)}>Follow {peer.user.name}</button>)}
            <button data-follow-presentation onClick={()=>onRequestLayout('studio')}>Studio layout</button>
            <button data-follow-presentation onClick={()=>onRequestLayout('immersive')}>Immersive layout</button>
            <button onClick={onCommands}>Command palette <kbd>Ctrl K</kbd></button>
            <button onClick={onArrange}>Arrange this layout</button>
            <button onClick={onFrame}><Maximize2 size={14} />Frame opened DNA</button>
            <button onClick={onResetHeadOn}><RotateCcw size={14} />Reset to head-on view</button>
            <button onClick={onToggleProperties}><Settings2 size={14} />Properties panel <kbd>N</kbd></button>
            <button onClick={onToggleDock}><Scissors size={14} />Sequence dock</button>
            <button onClick={onToggleCollection}><Layers size={14} />Scene collection</button>
            <button onClick={onReverseComplement}>Reverse-complement display · {activeStrand}</button>
            <button onClick={onToggleTheme}>{theme === "light" ? "Dark" : "Light"} theme</button>
            <button onClick={onToggleMotion}>{reducedMotion ? "Allow" : "Reduce"} motion</button>
            <button onClick={onConventional}>Conventional preset</button>
            <button onClick={onImmersive}>Reset this Immersive arrangement</button>
            <button onClick={onFeatures}>Accessible feature list</button>
          </StudioMenu>
          <StudioMenu label="Tools">
            <button onClick={onToggleAutomatic}>Automatic local context</button>
            {nav.filter(([id]) => ["analysis", "training", "alphafold", "research"].includes(id)).map(([id, Icon, label]) =>
              <button key={id} onClick={()=>onActivatePanel(id)}><Icon size={14} />{label}</button>)}
          </StudioMenu>
          <StudioMenu label="Annotate">
            <button disabled={!!busy} onClick={onSelect}><MousePointer2 size={14} />Base-snapped range</button>
            <button disabled={!!busy} onClick={()=>onChooseTool("pin")}>Pin between bases</button>
            <button disabled={!!busy} onClick={()=>onChooseTool("highlight")}>Highlight interval</button>
            <button disabled={!!busy} onClick={()=>onChooseTool("text")}>Anchored text</button>
            <button disabled={!!busy} onClick={()=>onChooseTool("draw")}><Tag size={14} />Locus sketch</button>
            <button disabled={!!busy} onClick={()=>onChooseTool("view-sketch")}>View sketch (camera attached)</button>
            <button onClick={onAnnotations}>Search and manage annotations</button>
          </StudioMenu>
          <StudioMenu label="Help"><button onClick={onTutorial}>Personalized tutorial</button><button onClick={onHints}>Navigation and editing hints</button></StudioMenu>
        </div>
  );
}
