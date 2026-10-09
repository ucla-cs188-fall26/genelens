import {useLayoutEffect} from 'react';
import {recordDiagnosticCommit} from '../shared/commit-diagnostic.js';
import {recordPhaseCommit} from '../shared/phase-diagnostic.js';
export function useCommitDiagnostic(component,instance='main'){
  useLayoutEffect(()=>{recordDiagnosticCommit(globalThis.window,component,instance);recordPhaseCommit(globalThis.window,component,instance);});
}
