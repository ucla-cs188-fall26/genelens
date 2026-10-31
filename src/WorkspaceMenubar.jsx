import React,{useId,useRef,useState,useCallback,useContext,createContext} from 'react';
import {useSettingsDestination,useSettingsDisclosure} from './settings-destination-context.js';
import {FilePlus,Layers,Download,Dna,Scissors,Settings2,History,Maximize2,RotateCcw,MousePointer2,Tag} from 'lucide-react';
import {StudioMenu} from './StudioChrome.jsx';
import {workspaceMenuRoutes} from '../shared/workspace-menu-commands.js';
import {undoShortcutLabel,commandSearchShortcutLabel} from '../shared/platform-shortcuts.js';

// Static leaf optimization only. Default React comparison keeps every prop,
// forwarded ref and context update live; command availability still rerenders.
const MenuIcons={FilePlus:React.memo(FilePlus),Layers:React.memo(Layers),Download:React.memo(Download),Dna:React.memo(Dna),Scissors:React.memo(Scissors),Settings2:React.memo(Settings2),History:React.memo(History),Maximize2:React.memo(Maximize2),RotateCcw:React.memo(RotateCcw),MousePointer2:React.memo(MousePointer2),Tag:React.memo(Tag)};

const AppearanceOpen=createContext(false),appearanceIds=['settings.appearance','settings.appearance.theme','settings.appearance.motion'];
function AppearanceMenu({children}){
 const element=useRef(null),[open,setOpen]=useState(false);
 const reveal=useCallback(()=>{if(element.current){element.current.open=true;setOpen(true);}},[]);
 useSettingsDisclosure({ids:appearanceIds,open,onOpen:reveal});
 return <AppearanceOpen.Provider value={open}><StudioMenu label="View" elementRef={element} onToggle={event=>setOpen(event.currentTarget.open)}>{children}</StudioMenu></AppearanceOpen.Provider>;
}

function menuRoute(prop,...args){
 const route=workspaceMenuRoutes.find(item=>item.prop===prop&&(!item.args||item.args.length===args.length&&item.args.every((value,index)=>Object.is(value,args[index]))));
 return {'data-workspace-command':route?.id||'', 'data-workspace-command-args':JSON.stringify(args)};
}
function availability(resolve,id,args){
 try{const value=typeof resolve==='function'?resolve(id,...args):null;if(value?.id===id)return {enabled:value.enabled===true,reason:value.enabled===true?null:value.disabledReason||'This command is unavailable in the current context.',checked:typeof value.checked==='boolean'||value.checked==='mixed'?value.checked:undefined};}catch{/* Unknown authority is not permission. */}
 return {enabled:false,reason:'Command availability could not be verified.',checked:undefined};
}
function ResolvedMenuItem({button,resolveCommand,readCommand}){
 const reasonId=useId(),id=button.props['data-workspace-command'],args=JSON.parse(button.props['data-workspace-command-args']||'[]'),state=availability(resolveCommand,id,args);
 const appearanceId=id==='view.theme'?'settings.appearance.theme':id==='view.motion'?'settings.appearance.motion':null,open=useContext(AppearanceOpen);
 const destination=useSettingsDestination(appearanceId,{ready:open}),group=useSettingsDestination(id==='view.theme'?'settings.appearance':null,{ready:open});
 const fieldRef=useCallback(node=>{destination.fieldRef.current=node;group.fieldRef.current=node;},[destination.fieldRef,group.fieldRef]);
 return <>{React.cloneElement(button,{...(appearanceId?{ref:fieldRef,'data-settings-control':appearanceId}:{}),disabled:undefined,'aria-disabled':!state.enabled,'aria-pressed':state.checked,'aria-describedby':state.reason?[button.props['aria-describedby'],reasonId].filter(Boolean).join(' '):button.props['aria-describedby'],onClick:event=>{
  if(!availability(readCommand,id,args).enabled){event.preventDefault?.();event.stopPropagation?.();return;}
  button.props.onClick?.(event);
 }},state.checked===true?<><span aria-hidden="true">✓ </span>{button.props.children}</>:button.props.children)}
 {state.reason&&<small id={reasonId} style={{display:'block',padding:'0 12px 8px',maxWidth:'100%',whiteSpace:'normal',overflowWrap:'anywhere'}}>{state.reason}</small>}</>;
}
function resolveTree(node,resolveCommand,readCommand){
 if(!React.isValidElement(node))return node;
 if(node.type==='button')return <ResolvedMenuItem key={node.key} button={node} resolveCommand={resolveCommand} readCommand={readCommand}/>;
 return React.cloneElement(node,{},React.Children.map(node.props.children,child=>resolveTree(child,resolveCommand,readCommand)));
}

export default function WorkspaceMenubar({replaying,conflictCount,peers,userId,activeStrand,theme,reducedMotion,nav,busy,onNew,onRenameWorkspace,onOpenControls,onImport,onCopy,onExportCenter,onExportWorkspace,onExportFasta,onExportAnnotations,onExportVcf,onEditDNA,onUndo,onConflicts,onAdvancedEditor,onActivatePanel,onFollow,onRequestLayout,onCommands,onArrange,onFrame,onResetHeadOn,onToggleProperties,onToggleDock,onToggleCollection,onReverseComplement,onToggleTheme,onToggleMotion,onConventional,onImmersive,onFeatures,onSceneControls,onWorkspaceStatus,onToggleAutomatic,onSelect,onChooseTool,onHighlightClicks,onAnnotations,onActivity,onTutorial,onHints,resolveCommand,readCommand=resolveCommand}) {
  const serverConflicts=Number.isSafeInteger(conflictCount)&&conflictCount>=0?`${conflictCount} server conflict${conflictCount===1?'':'s'}`:'server conflict count unavailable';
  const tree=(
        <div className="studio-menubar">
          <StudioMenu label="File">
            <button {...menuRoute('onNew')} onClick={onNew}><MenuIcons.FilePlus size={14} />New DNA workspace</button>
            {typeof onRenameWorkspace==='function'&&<button {...menuRoute('onRenameWorkspace')} onClick={onRenameWorkspace}>Rename workspace</button>}
            <button {...menuRoute('onOpenControls')} onClick={onOpenControls}><MenuIcons.Layers size={14} />Open workspace controls</button>
            <button {...menuRoute('onImport')} onClick={onImport}><MenuIcons.FilePlus size={14} />Import sequence, tracks or project</button>
            <button {...menuRoute('onCopy')} onClick={onCopy}>Create my copy</button>
            <button {...menuRoute('onExportCenter')} onClick={onExportCenter}><MenuIcons.Download size={14} />Export…</button>
            <button {...menuRoute('onExportWorkspace')} onClick={onExportWorkspace}><MenuIcons.Download size={14} />Export workspace</button>
            <button title={!replaying ? 'Export the saved working construct; excludes reference browsing and unsaved editor drafts.' : 'Export the working construct at the selected historical snapshot.'} {...menuRoute('onExportFasta')} onClick={onExportFasta}><MenuIcons.Dna size={14} />Export DNA FASTA</button>
            <button title="Export saved project and reference interval annotations at the current document or selected historical snapshot, independent of reference browsing." {...menuRoute('onExportAnnotations')} onClick={onExportAnnotations}><MenuIcons.Download size={14} />Export interval annotations (mapped BED)</button>
            <button title="Saved working construct or selected historical snapshot: one complex allele for a verified linear reference window; no inferred genotype. Unmapped/rearranged or ambiguous DNA is rejected." {...menuRoute('onExportVcf')} onClick={onExportVcf}>Export compatible difference (VCF)</button>
          </StudioMenu>
          <StudioMenu label="Edit">
            <button {...menuRoute('onEditDNA')} onClick={onEditDNA}><MenuIcons.Scissors size={14} />Edit DNA directly</button>
            <button {...menuRoute('onUndo',false)} onClick={()=>onUndo(false)}>Undo my last change <kbd>{undoShortcutLabel()}</kbd></button>
            <button {...menuRoute('onUndo',true)} onClick={()=>onUndo(true)}>Redo my change <kbd>{undoShortcutLabel(true)}</kbd></button>
            <button {...menuRoute('onConflicts')} onClick={onConflicts}>Recovery & conflicts ({serverConflicts})</button>
            <button {...menuRoute('onAdvancedEditor')} onClick={onAdvancedEditor}><MenuIcons.Settings2 size={14} />Advanced range editor</button>
            <button {...menuRoute('onActivatePanel','history')} onClick={()=>onActivatePanel("history")}><MenuIcons.History size={14} />History & replay</button>
          </StudioMenu>
          <AppearanceMenu>
            {peers.filter(peer=>peer.user.id!==userId).map(peer=><button key={peer.connectionId||peer.user.id} data-follow-command {...menuRoute('onFollow',peer.user.id)} onClick={()=>onFollow(peer.user.id)}>Follow {peer.user.name}</button>)}
            <button data-follow-presentation {...menuRoute('onRequestLayout','studio')} onClick={()=>onRequestLayout('studio')}>Studio layout</button>
            <button data-follow-presentation {...menuRoute('onRequestLayout','immersive')} onClick={()=>onRequestLayout('immersive')}>Immersive layout</button>
            <button {...menuRoute('onCommands')} onClick={onCommands}>Command palette <kbd>{commandSearchShortcutLabel()}</kbd></button>
            <button {...menuRoute('onArrange')} onClick={onArrange}>Arrange this layout</button>
            <button {...menuRoute('onFrame')} onClick={onFrame}><MenuIcons.Maximize2 size={14} />Frame opened DNA</button>
            <button {...menuRoute('onChooseTool','orbit')} onClick={()=>onChooseTool('orbit')}>Orbit molecule</button>
            <button {...menuRoute('onResetHeadOn')} onClick={onResetHeadOn}><MenuIcons.RotateCcw size={14} />Reset to head-on view</button>
            <button {...menuRoute('onToggleProperties')} onClick={onToggleProperties}><MenuIcons.Settings2 size={14} />Properties panel <kbd>N</kbd></button>
            <button {...menuRoute('onToggleDock')} onClick={onToggleDock}><MenuIcons.Scissors size={14} />Sequence dock</button>
            <button {...menuRoute('onToggleCollection')} onClick={onToggleCollection}><MenuIcons.Layers size={14} />Scene collection</button>
            <button {...menuRoute('onReverseComplement')} onClick={onReverseComplement}>Reverse-complement display · {activeStrand}</button>
            <button {...menuRoute('onToggleTheme')} onClick={onToggleTheme}>{theme === "light" ? "Dark" : "Light"} theme</button>
            <button {...menuRoute('onToggleMotion')} onClick={onToggleMotion}>{reducedMotion ? "Allow" : "Reduce"} motion</button>
            <button {...menuRoute('onConventional')} onClick={onConventional}>Conventional preset</button>
            <button {...menuRoute('onImmersive')} onClick={onImmersive}>Reset this Immersive arrangement</button>
            <button {...menuRoute('onFeatures')} onClick={onFeatures}>Accessible feature list</button>
            {onSceneControls&&<button {...menuRoute('onSceneControls')} onClick={onSceneControls}>Scene controls</button>}
            {onWorkspaceStatus&&<button {...menuRoute('onWorkspaceStatus')} onClick={onWorkspaceStatus}>Workspace save and synchronization status</button>}
          </AppearanceMenu>
          <StudioMenu label="Tools">
            <button {...menuRoute('onActivity')} onClick={onActivity}>Activity</button>
            <button {...menuRoute('onToggleAutomatic')} onClick={onToggleAutomatic}>Automatic local context</button>
            {nav.filter(([id]) => ["analysis", "training", "alphafold", "research"].includes(id)).map(([id, Icon, label]) =>
              <button key={id} {...menuRoute('onActivatePanel',id)} onClick={()=>onActivatePanel(id)}><Icon size={14} />{label}</button>)}
          </StudioMenu>
          <StudioMenu label="Annotate">
            <button disabled={!!busy} {...menuRoute('onChooseTool','select')} onClick={()=>onChooseTool('select')}>Select DNA in 3D</button>
            <button disabled={!!busy} {...menuRoute('onSelect')} onClick={onSelect}><MenuIcons.MousePointer2 size={14} />Base-snapped range</button>
            <button disabled={!!busy} {...menuRoute('onChooseTool','pin')} onClick={()=>onChooseTool("pin")}>Pin between bases</button>
            <button disabled={!!busy} {...menuRoute('onChooseTool','highlight')} onClick={()=>onChooseTool("highlight")}>Highlight interval</button>
            {typeof onHighlightClicks==='function'&&<button disabled={!!busy} {...menuRoute('onHighlightClicks')} onClick={onHighlightClicks}>Highlight by two clicks</button>}
            <button disabled={!!busy} {...menuRoute('onChooseTool','text')} onClick={()=>onChooseTool("text")}>Anchored text</button>
            <button disabled={!!busy} {...menuRoute('onChooseTool','draw')} onClick={()=>onChooseTool("draw")}><MenuIcons.Tag size={14} />Locus sketch</button>
            <button disabled={!!busy} {...menuRoute('onChooseTool','view-sketch')} onClick={()=>onChooseTool("view-sketch")}>View sketch (camera attached)</button>
            <button {...menuRoute('onAnnotations')} onClick={onAnnotations}>Search and manage annotations</button>
          </StudioMenu>
          <StudioMenu label="Help"><button {...menuRoute('onTutorial')} onClick={onTutorial}>Personalized tutorial</button><button {...menuRoute('onHints')} onClick={onHints}>Navigation and editing hints</button></StudioMenu>
        </div>
  );
  return resolveCommand===undefined?tree:resolveTree(tree,resolveCommand,readCommand);
}
