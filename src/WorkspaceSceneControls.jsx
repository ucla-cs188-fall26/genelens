import React from 'react';
import Modal from './WorkspaceModal.jsx';
import {sceneToolLabel} from '../shared/scene-tool-label.js';
export {sceneToolLabel} from '../shared/scene-tool-label.js';

export function ShortSceneHud({genome,chrom,mode,replaying,onOpen}){
 return <div className="short-scene-hud"><div aria-label="Current scene context"><strong>{genome} · {chrom}</strong><small>{sceneToolLabel(mode)} · {replaying?'Replay':'Live workspace'}</small></div><button type="button" aria-haspopup="dialog" onClick={onOpen}>Scene controls</button></div>;
}

export function SceneControlsDialog({onClose,location,toolbar,footer,context,caption,legend}){
 return <Modal title="Scene controls" onClose={onClose}><div className="scene-controls-content">{location}{toolbar}{footer}{context}{legend}{caption?.map(line=><p key={line}>{line}</p>)}</div></Modal>;
}
