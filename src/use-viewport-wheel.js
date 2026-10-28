import {useEffect} from 'react';
import {useViewerWheel} from './use-viewer-wheel.js';
const unavailable={owner:null,enabled:false,blocked:true,current:()=>false,preferences:null};
export function useViewportWheel({sceneElement,zoomHandler,zoom,viewTimer,viewFrame,bridge}){
 useEffect(()=>()=>{clearTimeout(viewTimer.current);cancelAnimationFrame(viewFrame.current);},[]);
 zoomHandler.current=(factor,anchor)=>zoom(factor,anchor);
 return useViewerWheel({elementRef:sceneElement,context:bridge?.wheelContext??unavailable});
}
