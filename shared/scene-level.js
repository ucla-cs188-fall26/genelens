/** Match the actual App renderer: only an explicit genome view is the atlas. */
export function resolveSceneLevel(view){return view?.sceneLevel==='genome'?'genome':view?.sceneLevel==='chromosome'||view?.span>=5e6?'chromosome':'sequence';}
