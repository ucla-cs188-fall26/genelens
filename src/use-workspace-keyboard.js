import {useEffect} from 'react';
import {keyboardControlOwnsEvent,keyboardTextOwnsEvent} from '../shared/keyboard-ownership.js';
import {useCommittedEvent} from './use-committed-event.js';

export function useWorkspaceKeyboard({toolOpen,historyIndex,work,user,readOnlyProject,state,range,runSnapshotInspection,modal,authIdentity,setContextMenu,setModal,setAutomationOpen,setMenuOpen,setPropertiesOpen,setAdvancedEditing,setLensOpen,setInteractionMode,setNoteEditor,activatePanel,undo,frameOpenedDNA,onFrameSelection,onDismissTransient}){
  const frameSelection=useCommittedEvent(onFrameSelection);
  const dismissTransient=useCommittedEvent(onDismissTransient);
  useEffect(() => {
    const closePopups = event => {
      if (!event.target.closest(".viewport-context-menu")) setContextMenu(null);
      document.querySelectorAll(".studio-menu[open]").forEach(menu => {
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
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setModal('commands');return;}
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
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && historyIndex === null && !readOnlyProject) { event.preventDefault(); undo(event.shiftKey); return; }
      if (keyboardControlOwnsEvent(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "F3") { event.preventDefault(); document.querySelector('[aria-label="Search genome"]')?.focus(); }
      if (event.key.toLowerCase() === "n") { event.preventDefault(); setPropertiesOpen(open => !open); }
      if (event.key === "Home" && historyIndex === null) { event.preventDefault(); frameOpenedDNA(); }
      if (event.key.toLowerCase() === "f" && historyIndex === null) { event.preventDefault(); frameSelection(); }
    };
    window.addEventListener("pointerdown", closePopups);
    window.addEventListener("keydown", shortcuts);
    return () => { window.removeEventListener("pointerdown", closePopups); window.removeEventListener("keydown", shortcuts); };
  }, [toolOpen, historyIndex, work?.id, user?.id, readOnlyProject, state.genome, state.chrom, state.browsingReference, state.start, state.sequence.length, range.start, range.end,runSnapshotInspection,modal]);
}
