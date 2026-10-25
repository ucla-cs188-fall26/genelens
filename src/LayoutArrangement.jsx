import React,{useState} from 'react';
import LayoutWidthField from './LayoutWidthField.jsx';
import {useSettingsDestination,SettingsControl,useSettingsDisclosure} from './settings-destination-context.js';
import {arrangementShelf,shelfSettingId,defaultShelfPins,normalizeShelfPins} from '../shared/arrangement-shelf.js';
import {useLayoutArrangementActions} from './use-layout-arrangement-actions.js';
const shelfLabels=arrangementShelf.map(item=>item.label);
const shelfDestinations=arrangementShelf.flatMap(item=>['pinned','earlier','later'].map(direction=>shelfSettingId(item.label,direction)));

export default function LayoutArrangement({layout,presentation,onChange,draftOwner,draftOpening,isCurrentDraft}) {
  const destination=useSettingsDestination('settings.layout');
  const [customizeOpen,setCustomizeOpen]=useState(false);
  useSettingsDisclosure({ids:shelfDestinations,open:customizeOpen,onOpen:()=>setCustomizeOpen(true)});
  const actions=useLayoutArrangementActions({layout,owner:draftOwner,opening:draftOpening,isCurrent:isCurrentDraft,onChange,presentation});
  const order=[...new Set([...(presentation.shelfOrder||[]).filter(label=>shelfLabels.includes(label)),...shelfLabels])];
  const pins=normalizeShelfPins(presentation.shelfPins??arrangementShelf.map(row=>row.id));
  function move(index,delta){const label=order[index];actions.update(old=>{const next=[...new Set([...(old.shelfOrder||[]).filter(item=>shelfLabels.includes(item)),...shelfLabels])],at=next.indexOf(label);if(at<0||at+delta<0||at+delta>=next.length)return null;[next[at],next[at+delta]]=[next[at+delta],next[at]];return {shelfOrder:next};});}
  return <section ref={destination.headingRef} tabIndex={-1} data-settings-destination="settings.layout"><p>These settings belong only to {layout}. They do not change sequence, selection, history or analysis inputs.</p>
    {['inspector','tools'].map(panel=><LayoutWidthField key={panel} layout={layout} panel={panel} presentation={presentation} onChange={onChange} inputRef={panel==='inspector'?destination.fieldRef:undefined} draftOwner={draftOwner} draftOpening={draftOpening} isCurrentDraft={isCurrentDraft}/>)}
    <label>Tool shelf density <SettingsControl id="settings.layout.density"><select value={presentation.shelfDensity||'comfortable'} onChange={event=>{const value=event.target.value;actions.update(()=>({shelfDensity:value}));}}><option value="comfortable">Comfortable</option><option value="compact">Compact (fine pointer)</option></select></SettingsControl></label>
    <details open={customizeOpen} onToggle={event=>setCustomizeOpen(event.currentTarget.open)}><summary>Customize tool shelf</summary><p>Keep shortcuts here or use the same actions from Menu. Tool order is saved separately for this layout.</p>
    <ol>{order.map((label,index)=>{const id=arrangementShelf.find(row=>row.label===label).id;return <li key={label}><label><SettingsControl id={shelfSettingId(label,'pinned')} ready={customizeOpen}><input type="checkbox" checked={pins.includes(id)} onChange={event=>{const checked=event.target.checked;actions.update(old=>{const previous=normalizeShelfPins(old.shelfPins??arrangementShelf.map(row=>row.id));return {shelfPins:normalizeShelfPins(checked?[...previous,id]:previous.filter(item=>item!==id))};});}}/></SettingsControl>Keep {label} in tool shelf</label> <SettingsControl id={shelfSettingId(label,'earlier')} ready={customizeOpen}><button disabled={index===0} aria-label={`Move ${label} earlier`} onClick={()=>move(index,-1)}>Earlier</button></SettingsControl> <SettingsControl id={shelfSettingId(label,'later')} ready={customizeOpen}><button disabled={index===order.length-1} aria-label={`Move ${label} later`} onClick={()=>move(index,1)}>Later</button></SettingsControl></li>;})}</ol></details>
    <SettingsControl id="settings.layout.reset"><button onClick={()=>actions.update(()=>({panelWidths:{inspector:290,tools:650},windowSizes:{},shelfOrder:[],shelfPins:defaultShelfPins(layout),shelfDensity:'comfortable',cardPositions:{}}))}>Reset this layout's arrangement</button></SettingsControl>
  </section>;
}
