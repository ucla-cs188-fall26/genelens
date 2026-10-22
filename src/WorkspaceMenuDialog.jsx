import React from 'react';
import Modal from './WorkspaceModal.jsx';
import WorkspaceCommandButton from './WorkspaceCommandButton.jsx';
const common=['workspace.open','edit.dna','edit.undo','tracks.open','annotations.open','workspace.status'];
const destinations=['commands.open','settings.open','view.scene-controls','view.evidence-controls','account.open','share.open'];
export default function WorkspaceMenuDialog({children,commands,onClose}){
 return <Modal title="Workspace menu" onClose={onClose}><div className="workspace-menu-content" onKeyDownCapture={event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229)return;
  const menu=event.target?.closest?.('.studio-menu[open]');if(menu&&event.currentTarget.contains(menu)){event.preventDefault();event.stopPropagation();menu.open=false;menu.querySelector('summary')?.focus();}
 }}>
  <section aria-label="Common workspace actions" className="workspace-menu-actions">{common.map(id=><WorkspaceCommandButton key={id} commandId={id} commands={commands}/>)}</section>
  <section aria-label="All workspace menus">{children}</section>
  <section aria-label="Settings, account and workspace destinations" className="workspace-menu-actions">{destinations.map(id=><WorkspaceCommandButton key={id} commandId={id} commands={commands}/>)}</section>
 </div></Modal>;
}
