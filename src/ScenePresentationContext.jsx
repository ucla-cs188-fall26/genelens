import React, {createContext, useContext} from 'react';
import {Html as DreiHtml} from '@react-three/drei';
import {presentationBudgets} from '../shared/adaptive-presentation.js';

// One shared pair of context identities for the scene assembly and every
// renderer family. This module must not import the scene or its renderers.
export const PresentationBudgetContext=createContext(presentationBudgets.full);
export const HtmlPortalContext=createContext(null);

export function Html({style,portal:explicitPortal,...props}){
  const portal=useContext(HtmlPortalContext);
  return <DreiHtml zIndexRange={[8,0]} {...props} portal={explicitPortal??portal} style={{pointerEvents:"auto",...style,fontSize:Math.max(12,typeof style?.fontSize==="number"?style.fontSize:12)}}/>;
}
