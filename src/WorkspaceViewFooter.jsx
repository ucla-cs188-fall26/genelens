import NavigationInputControls from './NavigationInputControls.jsx';
import React from 'react';
import RotationPrecisionControl from './RotationPrecisionControl.jsx';
import {SettingsControl,useSettingsDestination} from './settings-destination-context.js';
const scaleKeys={'Bases':'bases','Helix':'helix','Sequence overview':'sequence','Gene':'gene','Chromosome':'chromosome','Genome':'genome'};

export default function WorkspaceViewFooter({chromosomeSpan,sceneLevel,geneView,span,rotation,rotationOwner,isRotationCurrent,onDetail,onRotationChange,showInputSettings=false}) {
  const destination=useSettingsDestination('settings.navigation');
  return <div className="view-footer" ref={destination.fieldRef} tabIndex={-1} data-settings-destination="settings.navigation" aria-label="Scene navigation controls">
    <div className="lod-switch" role="group" aria-label="Genomic window and context presets">
      <span style={{fontSize:10,alignSelf:'center'}}>Window presets</span>
      {[
        ['Bases',72],['Helix',450],['Sequence overview',100000],['Gene',20000],['Chromosome',chromosomeSpan],['Genome',300000000],
      ].map(([label,targetSpan])=><SettingsControl key={label} id={'settings.navigation.scale.'+scaleKeys[label]} unavailableReason="Current chromosome size is unavailable; inspect metadata details or retry metadata."><button
        title={label==='Gene'?'Frame an annotated gene in genomic coordinates':`${label}: ${Number.isFinite(targetSpan)?targetSpan.toLocaleString()+' bp genomic window':'genomic context'}; camera distance is separate. DNA geometry is schematic.`}
        disabled={label==='Chromosome'&&(!Number.isSafeInteger(targetSpan)||targetSpan<=0)}
        className={(label==='Genome'&&sceneLevel==='genome')||(label==='Chromosome'&&sceneLevel==='chromosome')||(label==='Bases'&&!geneView&&sceneLevel==='sequence'&&span===72)||(label==='Helix'&&!geneView&&sceneLevel==='sequence'&&span===450)||(label==='Sequence overview'&&!geneView&&sceneLevel==='sequence'&&span===100000)||(label==='Gene'&&!!geneView&&sceneLevel==='sequence')?'active':''}
        onClick={()=>{if(label==='Chromosome'&&(!Number.isSafeInteger(targetSpan)||targetSpan<=0))return;onDetail(label,targetSpan);}}>{label}</button></SettingsControl>)}
    </div>
    {showInputSettings&&<NavigationInputControls/>}
    <label className="rotate-control">Rotation{' '}<SettingsControl id="settings.navigation.rotation"><input aria-label="Rotate DNA" type="range" min="-3.14" max="3.14" step=".01" value={rotation} onChange={onRotationChange}/></SettingsControl><output aria-label="Current rotation">{Number.isFinite(rotation)?rotation+' rad':'Unavailable'}</output></label>
    <RotationPrecisionControl rotation={rotation} owner={rotationOwner} isCurrent={isRotationCurrent} onChange={onRotationChange}/>
  </div>;
}
