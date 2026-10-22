import React from 'react';
import {shelfLabels} from './StudioChrome.jsx';
import {useSettingsDestination} from './settings-destination-context.js';

export default function LayoutArrangement({layout,presentation,onChange}) {
  const destination=useSettingsDestination('settings.layout');
  const order=[...new Set([...(presentation.shelfOrder||[]).filter(label=>shelfLabels.includes(label)),...shelfLabels])];
  function move(index,delta){const next=[...order];[next[index],next[index+delta]]=[next[index+delta],next[index]];onChange({shelfOrder:next});}
  return <section ref={destination.headingRef} tabIndex={-1} data-settings-destination="settings.layout"><p>These settings belong only to {layout}. They do not change sequence, selection, history or analysis inputs.</p>
    {['inspector','tools'].map(panel=><label key={panel}>{panel==='inspector'?'Properties width':'Tool panel width'} (pixels)<input ref={panel==='inspector'?destination.fieldRef:undefined} type="number" min={panel==='inspector'?240:320} max={panel==='inspector'?600:1000} value={presentation.windowSizes?.[panel==='inspector'?'properties':'tools']?.width??presentation.panelWidths?.[panel]??(panel==='inspector'?290:650)} onChange={event=>{const value=Number(event.target.value),key=panel==='inspector'?'properties':'tools';if(value>=(panel==='inspector'?240:320)&&value<=(panel==='inspector'?600:1000))onChange({panelWidths:{...presentation.panelWidths,[panel]:value},windowSizes:{...presentation.windowSizes,[key]:{...presentation.windowSizes?.[key],width:value}}});}}/></label>)}
    <label>Tool shelf density <select value={presentation.shelfDensity||'comfortable'} onChange={event=>onChange({shelfDensity:event.target.value})}><option value="comfortable">Comfortable</option><option value="compact">Compact (fine pointer)</option></select></label>
    <ol>{order.map((label,index)=><li key={label}>{label} <button disabled={index===0} aria-label={`Move ${label} earlier`} onClick={()=>move(index,-1)}>Earlier</button> <button disabled={index===order.length-1} aria-label={`Move ${label} later`} onClick={()=>move(index,1)}>Later</button></li>)}</ol>
    <button onClick={()=>onChange({panelWidths:{inspector:290,tools:650},windowSizes:{},shelfOrder:[],shelfDensity:'comfortable',cardPositions:{}})}>Reset this layout's arrangement</button>
  </section>;
}
