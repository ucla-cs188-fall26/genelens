import {primaryShortcutModifier} from '../shared/platform-shortcuts.js';
import {useEffect} from 'react';
import {keyboardControlOwnsEvent,keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {useCommittedEvent} from './use-committed-event.js';

export function useWorkspaceKeyboard({toolOpen,historyIndex,work,user,readOnlyProject,state,range,runSnapshotInspection,modal,authIdentity,setContextMenu,setModal,setAutomationOpen,setMenuOpen,setPropertiesOpen,setAdvancedEditing,setLensOpen,setInteractionMode,setNoteEditor,activatePanel,undo,frameOpenedDNA,onFrameSelection,onDeleteSelection,onDismissTransient,rootRef,platform=globalThis.navigator?.platform??''}){
  const frameSelection=useCommittedEvent(onFrameSelection);
  const deleteSelection=useCommittedEvent(onDeleteSelection);
  const dismissTransient=useCommittedEvent(onDismissTransient);
  useEffect(() => {
    let active=true;const ownedRoot=rootRef?.current;
    const closePopups = event => {
      if(!active)return;
      // Explicit App ownership fails closed during boot, replacement or teardown.
      // Standalone callers which omit rootRef keep their legacy document scope.
      if(rootRef!==undefined&&(!ownedRoot||rootRef?.current!==ownedRoot||ownedRoot.isConnected===false||!ownedRoot.contains(event.target)))return;
      if (!event.target.closest(".viewport-context-menu")) setContextMenu(null);
      (rootRef===undefined?document:ownedRoot).querySelectorAll(".studio-menu[open]").forEach(menu => {
        const content=menu.closest?.('.workspace-menu-content'),dialog=content?.closest?.('[data-workspace-modal]');
        // Modal categories are in flow. Collapsing one on header pointerdown
        // moves Close before pointerup/click; native toggles/Escape still own it.
        if(modal==='workspace-menu'&&dialog&&dialog.contains(menu)&&dialog===event.target.closest?.('[data-workspace-modal]')&&(rootRef===undefined||ownedRoot.contains(content)))return;
        if (!menu.contains(event.target)) menu.open = false;
      });
    };
    const shortcuts = event => {
      if(runSnapshotInspection?.workspaceId===work?.id)return;
      if(event.isComposing||event.keyCode===229||event.defaultPrevented)return;
      // Shared modal owns keyboard interaction, even if focus was still on the
      // background during its opening commit. Native text undo remains native.
      if(modal){if(event.key==='Escape'){event.preventDefault();setModal(null);}return;}
      if(!work||authIdentity.current.phase!=='verified')return;
      if(primaryShortcutModifier(event,platform)&&!event.shiftKey&&event.key.toLowerCase()==='k'){event.preventDefault();setModal('commands');return;}
      if (event.key === "Escape") {
        const owned=dismissTransient(event);if(owned!==undefined){if(owned)event.preventDefault();return;}
        setAutomationOpen(false);
        setContextMenu(null); setMenuOpen(false); setPropertiesOpen(false); setModal(null); setAdvancedEditing(false);
        setLensOpen(false); setInteractionMode("orbit"); setNoteEditor(null);
        document.querySelectorAll(".studio-menu[open]").forEach(menu => { menu.open = false; });
        if (toolOpen) activatePanel("explore");
        return;
      }
      if (keyboardTextOwnsEvent(event.target)) return;
      if (primaryShortcutModifier(event,platform) && event.key.toLowerCase() === "z" && historyIndex === null && !readOnlyProject) { event.preventDefault(); undo(event.shiftKey); return; }
      if (keyboardControlOwnsEvent(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (["Backspace", "Delete"].includes(event.key) && historyIndex === null && !readOnlyProject && deleteSelection(event) === true) { event.preventDefault(); return; }
      if (event.key === "F3") { event.preventDefault(); document.querySelector('[aria-label="Search genome"]')?.focus(); }
      if (event.key.toLowerCase() === "n") { event.preventDefault(); setPropertiesOpen(open => !open); }
      if (event.key === "Home" && historyIndex === null) { event.preventDefault(); frameOpenedDNA(); }
      if (event.key.toLowerCase() === "f" && historyIndex === null) { event.preventDefault(); frameSelection(); }
    };
    window.addEventListener("pointerdown", closePopups);
    window.addEventListener("keydown", shortcuts);
    return () => { active=false;window.removeEventListener("pointerdown", closePopups); window.removeEventListener("keydown", shortcuts); };
  }, [toolOpen, historyIndex, work?.id, user?.id, readOnlyProject, state.genome, state.chrom, state.browsingReference, state.start, state.sequence.length, range.start, range.end,runSnapshotInspection,modal,rootRef,platform]);
}
