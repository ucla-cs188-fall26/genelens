import React from 'react';
import LayoutWidthField from './LayoutWidthField.jsx';
import {useSettingsDestination,SettingsControl} from './settings-destination-context.js';
import {arrangementShelf,shelfSettingId} from '../shared/arrangement-shelf.js';
const shelfLabels=arrangementShelf.map(item=>item.label);

export default function LayoutArrangement({layout,presentation,onChange,draftOwner,draftOpening,isCurrentDraft}) {
  const destination=useSettingsDestination('settings.layout');
  const order=[...new Set([...(presentation.shelfOrder||[]).filter(label=>shelfLabels.includes(label)),...shelfLabels])];
  function move(index,delta){const next=[...order];[next[index],next[index+delta]]=[next[index+delta],next[index]];onChange({shelfOrder:next});}
  return <section ref={destination.headingRef} tabIndex={-1} data-settings-destination="settings.layout"><p>These settings belong only to {layout}. They do not change sequence, selection, history or analysis inputs.</p>
    {['inspector','tools'].map(panel=><LayoutWidthField key={panel} layout={layout} panel={panel} presentation={presentation} onChange={onChange} inputRef={panel==='inspector'?destination.fieldRef:undefined} draftOwner={draftOwner} draftOpening={draftOpening} isCurrentDraft={isCurrentDraft}/>)}
    <label>Tool shelf density <SettingsControl id="settings.layout.density"><select value={presentation.shelfDensity||'comfortable'} onChange={event=>onChange({shelfDensity:event.target.value})}><option value="comfortable">Comfortable</option><option value="compact">Compact (fine pointer)</option></select></SettingsControl></label>
    <ol>{order.map((label,index)=><li key={label}>{label} <SettingsControl id={shelfSettingId(label,'earlier')}><button disabled={index===0} aria-label={`Move ${label} earlier`} onClick={()=>move(index,-1)}>Earlier</button></SettingsControl> <SettingsControl id={shelfSettingId(label,'later')}><button disabled={index===order.length-1} aria-label={`Move ${label} later`} onClick={()=>move(index,1)}>Later</button></SettingsControl></li>)}</ol>
    <SettingsControl id="settings.layout.reset"><button onClick={()=>onChange({panelWidths:{inspector:290,tools:650},windowSizes:{},shelfOrder:[],shelfDensity:'comfortable',cardPositions:{}})}>Reset this layout's arrangement</button></SettingsControl>
  </section>;
}
