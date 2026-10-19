import {useEffect} from 'react';

export function useViewportWheel({workspaceId,sceneElement,zoomHandler,zoom,viewTimer,viewFrame}){
  useEffect(() => () => { clearTimeout(viewTimer.current); cancelAnimationFrame(viewFrame.current); }, []);
  zoomHandler.current = (factor,anchor) => zoom(factor,anchor);
  useEffect(() => {
    const element = sceneElement.current;
    if (!element) return;
    const wheel = event => {
      event.preventDefault();
      event.stopPropagation();
      // The atlas wheel pick already opened the chromosome under the pointer.
      if (event.biolensChromosomeZoom) return;
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1);
      zoomHandler.current(Math.exp(Math.max(-250, Math.min(250, delta)) * 0.0018),event.biolensZoomCoordinate);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [workspaceId]);
}
