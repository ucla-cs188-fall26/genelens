import React,{useId} from 'react';
import Modal from './WorkspaceModal.jsx';
import {navigationHints} from '../shared/navigation-hints.js';

export default function NavigationHintsDialog({onClose,onDismiss,mode,highlightPlacement,navigationPreferences,readOnly,replaying,level,scope,readCommand,onCommand}){
 const hints=navigationHints({mode,highlightPlacement,navigationPreferences,readOnly,replaying,level});
 const reasonId=useId();
 const links=['view.tool.orbit','annotate.select','view.head-on','view.dock'].map(id=>readCommand?.(id)).filter(Boolean);
 return <Modal title="Navigation and editing hints" onClose={onClose}>
  <div className="first-use-hints-text" tabIndex={0} aria-label="Schematic genome workspace guidance"><strong>{hints.modeLabel}</strong><p>{hints.scopeLabel}</p><p>{hints.interaction}</p><p>{hints.wheel}</p><p>{hints.precision}</p><p>{hints.keyboard}</p><p>{hints.input}</p></div>
  <div className="navigation-hint-commands" role="group" aria-label="Related workspace commands">{links.map(command=><div key={command.id}>
   <button type="button" disabled={!command.enabled} aria-describedby={!command.enabled?reasonId+'-'+command.id:undefined} onClick={()=>{if(scope?.isCurrent()!==true)return;const current=readCommand?.(command.id);if(current?.enabled&&scope.isCurrent()===true)onCommand?.(command.id);}}>{command.label}</button>
   {!command.enabled&&<small id={reasonId+'-'+command.id}>{command.disabledReason}</small>}
  </div>)}</div>
  <button type="button" onClick={onDismiss}>Got it</button>
 </Modal>;
}
