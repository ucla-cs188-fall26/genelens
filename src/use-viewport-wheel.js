import {useEffect} from 'react';
import {genomeControlOwnsInput} from '../shared/genome-input-ownership.js';

export function useViewportWheel({workspaceId,sceneElement,zoomHandler,zoom,viewTimer,viewFrame}){
  useEffect(() => () => { clearTimeout(viewTimer.current); cancelAnimationFrame(viewFrame.current); }, []);
  zoomHandler.current = (factor,anchor) => zoom(factor,anchor);
  useEffect(() => {
    const element = sceneElement.current;
    if (!element) return;
    const wheel = event => {
      if(event.defaultPrevented||genomeControlOwnsInput(event))return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      if(!event.biolensChromosomeZoom&&(!Number.isFinite(delta)||delta===0))return;
      event.preventDefault();
      event.stopPropagation();
      // The atlas wheel pick already opened the chromosome under the pointer.
      if (event.biolensChromosomeZoom) return;
      zoomHandler.current(Math.exp(Math.max(-250, Math.min(250, delta)) * 0.0018),event.biolensZoomCoordinate);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [workspaceId]);
}
