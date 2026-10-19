import React from 'react';
import { Dna } from 'lucide-react';

export default function WorkspaceModebar({nav,shownPanel,projectName,onActivatePanel}) {
  return <div className="studio-modebar">
    <span className="studio-session-label"><Dna size={13} /> Genome Studio</span>
    <nav className="studio-workspaces" aria-label="Workspace modes" onFocusCapture={event=>{
      const button=event.target.closest('button'),strip=event.currentTarget.parentElement;
      if(!button)return;
      const target=button.getBoundingClientRect(),bounds=strip.getBoundingClientRect();
      if(target.left<bounds.left)strip.scrollLeft+=target.left-bounds.left;
      else if(target.right>bounds.right)strip.scrollLeft+=target.right-bounds.right;
    }}>
      {nav.map(([id, Icon, label]) => <button key={id} aria-label={label}
        className={shownPanel === id ? "active" : ""} onClick={() => onActivatePanel(id)}>
        <Icon size={13} /><span>{{ explore: "Layout", edit: "Sequence", analysis: "Design", training: "Training", alphafold: "AlphaFold", research: "Research", history: "History" }[id]}</span>
      </button>)}
    </nav>
    <span className="studio-project-name">{projectName}</span>
  </div>;
}
