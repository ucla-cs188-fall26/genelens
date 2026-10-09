import {useSyncExternalStore} from 'react';
import {createReducedMotionStore} from '../shared/reduced-motion-store.js';

const store = createReducedMotionStore(() => typeof window === 'undefined'
  ? null : window.matchMedia('(prefers-reduced-motion: reduce)'));
const serverSnapshot = () => false;
export function useReducedMotion() {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, serverSnapshot);
}
