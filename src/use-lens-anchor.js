import {useLayoutEffect,useMemo,useState} from 'react';
import {createLensAnchorStore} from '../shared/lens-anchor-store.js';

/** Only coordinate identity and geometry invalidate a screen projection.
 * Focus receipts, pin collections and other non-geometric preferences must not
 * move an interactive lens between pointerdown and click. */
export function useLensAnchor({owner,state,historyIndex,strand,layout,view,range,dockOpen,propertiesOpen,menuOpen,presentation}){
 const [store]=useState(createLensAnchorStore);
 const scope=useMemo(()=>({}),[owner,state.genome,state.chrom,state.start,state.sequenceRevision?.id,state.sequence,historyIndex,strand,layout,view.center,view.span,view.rotation,view.camera,range.start,range.end,dockOpen,view.dockHeight,propertiesOpen,menuOpen,presentation.panelWidths?.inspector,presentation.panelWidths?.tools,presentation.shelfDensity]);
 useLayoutEffect(()=>{store.activate(scope);},[store,scope]);
 const publish=useMemo(()=>value=>store.publish(scope,value),[store,scope]);
 return {store,scope,publish};
}
