import {useEffect,useLayoutEffect,useRef} from 'react';
import {attachResourceSnapshot} from '../shared/resource-snapshot.js';
import {workspaceJobs} from './use-workspace-jobs.js';
import {workspaceFieldDiagnostics} from './use-workspace-field.js';

export function useResourceSnapshot(host,enabled,readContext){
 const committed=useRef(null);
 useLayoutEffect(()=>{committed.current=enabled?readContext:null;});
 useEffect(()=>enabled?attachResourceSnapshot(host,()=>committed.current?.()):undefined,[host,enabled]);
}

export function useMountedResourceDiagnostics(owner,location,view,live,cache,readAutomaticScene=null){
 const host=globalThis.window,enabled=host?.__BIOLENS_RESOURCE_DIAGNOSTIC__?.enabled===true;
 // This closure is only executed on an explicit valid request after commit.
 // Disabled renders never enumerate counters, access storage or read a clock.
 useResourceSnapshot(host,enabled,()=>({owner,genome:location.genome,chrom:location.chrom,start:location.start,end:location.end,center:view.center,span:view.span,live,readEvidence:()=>cache.current.diagnostics(),readJobs:()=>workspaceJobs.diagnostics(),readFields:workspaceFieldDiagnostics,readAutomaticScene}));
}
