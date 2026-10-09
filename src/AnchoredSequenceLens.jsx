import {useCallback,useSyncExternalStore} from 'react';
import {lensAnchorStyle} from '../shared/lens-anchor-store.js';

export default function AnchoredSequenceLens({store,scope,sceneRef,children}){
 const snapshot=useCallback(()=>store.snapshot(scope),[store,scope]);
 const anchor=useSyncExternalStore(store.subscribe,snapshot,snapshot);
 return <section className="scene-sequence-lens" aria-label="Local sequence lens" style={lensAnchorStyle(anchor,sceneRef.current?.clientWidth,sceneRef.current?.clientHeight)}>{children}</section>;
}
