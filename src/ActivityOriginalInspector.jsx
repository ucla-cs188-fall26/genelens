import React from 'react';
import {api,download} from './api.js';
import {useWorkspaceJobs} from './use-workspace-jobs.js';
import {useActivityOriginalInspector} from './use-activity-original-inspector.js';

export default function ActivityOriginalInspector({workspaceId,actorId,scopeOwner,selection,onClose,request=api,exportText=download,headingRef}){
  const snapshot=useWorkspaceJobs(workspaceId);
  const inspector=useActivityOriginalInspector({workspaceId,actorId,scopeOwner,selection,snapshot,request,exportText});
  const state=inspector.state;
  return <section aria-label="Original Activity record">
    <h2 ref={headingRef} tabIndex={-1}>Live workspace original job observation</h2>
    <p>Immutable original record, not the historical document snapshot or evidence that a result applies to current DNA. Inspection and export do not apply results or start work.</p>
    {state.selection&&<p>Original {state.selection.kind}: {state.selection.id}</p>}
    {state.status==='loading'&&<p role="status">Loading original record…</p>}
    {state.status==='unavailable'&&<p role="alert">{state.message}</p>}
    {state.status==='ready'&&<>
      <p>Showing {state.preview.length} of {state.totalCharacters} UTF-16 text characters.{state.truncated?' Excerpt; export contains the full original record.':' Complete serialized original record.'}</p>
      <details><summary>Original record JSON</summary><pre>{state.preview}</pre></details>
      <button onClick={inspector.exportOriginal}>Export full original record</button>
    </>}
    {onClose&&<button onClick={()=>inspector.close(onClose)}>Close original record</button>}
  </section>;
}
