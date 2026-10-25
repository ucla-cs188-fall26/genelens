import React,{useId} from 'react';
import {SettingsControl} from './settings-destination-context.js';
import {useLayoutWidthDraft} from './use-layout-width-draft.js';

export default function LayoutWidthField({layout,panel,presentation,onChange,inputRef,draftOwner,draftOpening,isCurrentDraft}){
 const inspector=panel==='inspector',key=inspector?'properties':'tools',label=inspector?'Properties width':'Tool panel width',min=inspector?240:320,max=inspector?600:1000;
 const value=presentation.windowSizes?.[key]?.width??presentation.panelWidths?.[panel]??(inspector?290:650),id=useId();
 const draft=useLayoutWidthDraft({layout,panel,value,min,max,owner:draftOwner,opening:draftOpening,isCurrent:isCurrentDraft,onCommit:onChange,presentation});
 const message=!draft.ready?'Reopen layout settings for the current account and layout.':!draft.valid?`Enter a finite width from ${min} to ${max} pixels. Press Escape to restore the last width.`:draft.dirty?'Press Enter to apply this width, or Escape to restore the last width.':null;
 return <><label>{label} (pixels)<SettingsControl id={inspector?'settings.layout.properties-width':'settings.layout.tools-width'}><input ref={inputRef} type="number" min={min} max={max} value={draft.raw} readOnly={!draft.ready} aria-invalid={!draft.valid||undefined} aria-describedby={message?id:undefined} onChange={draft.onChange} onKeyDown={draft.onKeyDown}/></SettingsControl></label>{message&&<small id={id}>{message}</small>}</>;
}
