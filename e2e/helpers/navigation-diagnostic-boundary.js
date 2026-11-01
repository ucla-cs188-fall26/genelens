// Revisit an existing eligible locus ONLY in an explicitly instrumented run.
// Normal acceptance retains its original crypto-random boundary selection.
export function readNavigationDiagnosticBoundary(env){
 const raw=env.BIOLENS_NAVIGATION_DIAGNOSTIC_BOUNDARY;if(raw===undefined)return null;
 if(!['BIOLENS_NAVIGATION_CPU_DIAGNOSTIC','BIOLENS_NAVIGATION_COLD_CPU_DIAGNOSTIC','BIOLENS_PHASE_TRACE','BIOLENS_TIMELINE_TRACE','BIOLENS_INPUT_PRESENTATION_TRACE'].some(key=>env[key]==='1'))throw Error('A fixed navigation boundary is diagnostic-only; normal acceptance may not override its original random locus.');
 if(typeof raw!=='string'||!/^\d+$/.test(raw))throw Error('Diagnostic boundary must be an original eligible integer string.');
 const value=Number(raw);if(!Number.isSafeInteger(value)||String(value)!==raw||value<10000000||value>13900000||(value-10000000)%100000!==0)throw Error('Diagnostic boundary must be10000000..13900000 in original100000 increments.');
 return value;
}
