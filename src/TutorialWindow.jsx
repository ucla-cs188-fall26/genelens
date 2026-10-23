import React from 'react';
import AdaptiveTutorial from './AdaptiveTutorial.jsx';

export default function TutorialWindow({userId,currentLayout,collapsed,modalOpen,onToggle,onClose,onApply,focusRef,surfaceRef}) {
  return <aside ref={surfaceRef} className="tutorial-window" aria-label="Tutorial window" inert={modalOpen?true:undefined} aria-hidden={modalOpen?true:undefined}>
    <header><strong>BioLens guide</strong><button ref={focusRef} aria-expanded={!collapsed} aria-controls="biolens-tutorial-content" onClick={onToggle}>{collapsed?'Expand tutorial':'Minimize tutorial'}</button><button aria-label="Close tutorial window" onClick={onClose}>×</button></header>
    <div id="biolens-tutorial-content" hidden={collapsed}><AdaptiveTutorial key={userId} userId={userId} currentLayout={currentLayout} onApply={onApply} onClose={onClose}/></div>
  </aside>;
}
