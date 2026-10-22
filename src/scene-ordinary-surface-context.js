import {createContext} from 'react';

// Presentation-only registration shared by the actual Canvas and Html portal.
// Null preserves standalone renderer callers; no scene/scientific store here.
export const SceneOrdinarySurfaceContext=createContext(null);
