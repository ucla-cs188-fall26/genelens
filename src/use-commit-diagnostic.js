import {useLayoutEffect} from 'react';
import {recordDiagnosticCommit} from '../shared/commit-diagnostic.js';
export function useCommitDiagnostic(component,instance='main'){
  useLayoutEffect(()=>{recordDiagnosticCommit(globalThis.window,component,instance);});
}
