import NavigationInputControls from './NavigationInputControls.jsx';
import React from 'react';
import {SettingsControl,useSettingsDestination} from './settings-destination-context.js';
const scaleKeys={'Bases':'bases','Helix':'helix','Sequence overview':'sequence','Gene':'gene','Chromosome':'chromosome','Genome':'genome'};
const viewLevels=[
  ['Molecule',[['Bases',72],['Helix',450]]],
  ['Genomic context',[['Sequence overview',100000],['Gene',20000],['Chromosome',null],['Genome',300000000]]],
];

export default function WorkspaceViewFooter({chromosomeSpan,sceneLevel,geneView,span,onDetail,showInputSettings=false}) {
  const destination=useSettingsDestination('settings.navigation');
  return <div className="view-footer" ref={destination.fieldRef} tabIndex={-1} data-settings-destination="settings.navigation" aria-label="Scene navigation controls">
    <div className="lod-switch" role="group" aria-label="View level">
      <span className="view-level-title">View level</span>
      {viewLevels.map(([category,levels])=><div className="view-level-group" role="group" aria-label={category} key={category}>
        <span className="view-level-category">{category}</span>
        {levels.map(([label,configuredSpan])=>{const targetSpan=label==='Chromosome'?chromosomeSpan:configuredSpan;const active=(label==='Genome'&&sceneLevel==='genome')||(label==='Chromosome'&&sceneLevel==='chromosome')||(label==='Bases'&&!geneView&&sceneLevel==='sequence'&&span===72)||(label==='Helix'&&!geneView&&sceneLevel==='sequence'&&span===450)||(label==='Sequence overview'&&!geneView&&sceneLevel==='sequence'&&span===100000)||(label==='Gene'&&!!geneView&&sceneLevel==='sequence');return <SettingsControl key={label} id={'settings.navigation.scale.'+scaleKeys[label]} unavailableReason="Current chromosome size is unavailable; inspect metadata details or retry metadata."><button
        title={label==='Gene'?'Frame an annotated gene in genomic coordinates':`${label}: ${Number.isFinite(targetSpan)?targetSpan.toLocaleString()+' bp genomic window':'genomic context'}; camera distance is separate. DNA geometry is schematic.`}
        disabled={label==='Chromosome'&&(!Number.isSafeInteger(targetSpan)||targetSpan<=0)}
        className={active?'active':''} aria-pressed={active}
        onClick={()=>{if(label==='Chromosome'&&(!Number.isSafeInteger(targetSpan)||targetSpan<=0))return;onDetail(label,targetSpan);}}>{label}</button></SettingsControl>;})}
      </div>)}
    </div>
    {showInputSettings&&<NavigationInputControls/>}
  </div>;
}
