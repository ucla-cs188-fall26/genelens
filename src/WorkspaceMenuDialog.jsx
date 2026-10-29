import React from 'react';
import Modal from './WorkspaceModal.jsx';
import WorkspaceCommandButton from './WorkspaceCommandButton.jsx';
import {FolderOpen,Scissors,RotateCcw,Layers,Tag,Activity,Search,Settings2,Maximize2,Eye,User,Users} from 'lucide-react';

const common=['workspace.open','edit.dna','edit.undo','tracks.open','annotations.open','workspace.status'];
const destinations=['commands.open','settings.open','view.scene-controls','view.evidence-controls','account.open','share.open'];
const icons={'workspace.open':FolderOpen,'edit.dna':Scissors,'edit.undo':RotateCcw,'tracks.open':Layers,'annotations.open':Tag,'workspace.status':Activity,'commands.open':Search,'settings.open':Settings2,'view.scene-controls':Maximize2,'view.evidence-controls':Eye,'account.open':User,'share.open':Users};
export default function WorkspaceMenuDialog({children,commands,onClose}){
 return <Modal title="Workspace menu" onClose={onClose}><div className="workspace-menu-content" onKeyDownCapture={event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229)return;
  const menu=event.target?.closest?.('.studio-menu[open]');if(menu&&event.currentTarget.contains(menu)){event.preventDefault();event.stopPropagation();menu.open=false;menu.querySelector('summary')?.focus();}
 }}>
  <section aria-label="Common workspace actions" className="workspace-menu-section"><h3>Quick access</h3><div className="workspace-menu-actions">{common.map(id=><WorkspaceCommandButton key={id} commandId={id} commands={commands} icon={icons[id]}/>)}</div></section>
  <section aria-label="All workspace menus" className="workspace-menu-section workspace-menu-categories"><h3>Browse commands</h3>{children}</section>
  <section aria-label="Settings, account and workspace destinations" className="workspace-menu-section"><h3>Workspace &amp; preferences</h3><div className="workspace-menu-actions">{destinations.map(id=><WorkspaceCommandButton key={id} commandId={id} commands={commands} icon={icons[id]}/>)}</div></section>
 </div></Modal>;
}
