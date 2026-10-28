import React, {useContext} from 'react';
import WindowResize from './WindowResize.jsx';
import {WindowArrangementContext} from './window-arrangement-context.js';

export {WindowArrangementContext};
const keys={
  'automatic context':'automatic-context', 'scene collection':'scene-collection',
  'tool panel':'tools', 'version history':'history', 'sequence editor':'sequence-editor',
  properties:'properties', 'sequence lens':'sequence-lens', 'genomic context':'genomic-context',
};

// Window geometry belongs to a local layout, never the scientific workspace.
// Capture that layout in the callback so a late pointer release cannot save
// geometry into a newly selected arrangement.
export default function PersistedWindowResize({windowKey,onResize,...props}){
  const arrangement=useContext(WindowArrangementContext);
  const key=windowKey??keys[props.label]??(arrangement?.modal?`dialog:${arrangement.modal}`:null);
  if(!arrangement||!key)return <WindowResize {...props} onResize={onResize}/>;
  const {layout,presentation,setPresentationForLayout}=arrangement;
  const size=presentation.windowSizes?.[key];
  return <WindowResize {...props} resetKey={JSON.stringify([arrangement.userId??null,arrangement.workspaceId??null,layout,key])} persistedSize={size} onResize={next=>{
    setPresentationForLayout(layout,old=>({
      windowSizes:{...old.windowSizes,[key]:next},
      ...(['tools','properties'].includes(key)?{panelWidths:{...old.panelWidths,[key==='tools'?'tools':'inspector']:next.width}}:{}),
    }));
    onResize?.(next);
  }}/>;
}
