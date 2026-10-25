// Display metadata only. Commands retain their current actor/source checks at
// invocation; these values never grant authority to issue an operation.
export function exactToolAvailability({verified,workspaceId,historyIndex,navigationPending,browsingReference,viewer}={}){
 let reason='';
 if(typeof verified!=='boolean'||typeof navigationPending!=='boolean'||typeof browsingReference!=='boolean'||typeof viewer!=='boolean'||historyIndex!==null&&(!Number.isSafeInteger(historyIndex)||historyIndex<0))reason='Exact tool availability is not ready.';
 else if(!verified)reason='Wait for your session to be verified before using exact tools.';
 else if(typeof workspaceId!=='string'||!workspaceId)reason='Open a workspace before using exact tools.';
 else if(historyIndex!==null)reason='Return to the current revision before using exact tools.';
 else if(navigationPending)reason='Wait for navigation to finish before using exact tools.';
 else if(browsingReference)reason='Return to the working DNA before using these project-coordinate tools.';
 const rangeEnabled=!reason;
 return {
  rangeAvailability:{enabled:rangeEnabled,reason,notice:rangeEnabled&&viewer?'Read-only workspace: this range is for local inspection only.':''},
  mutationAvailability:{enabled:rangeEnabled&&!viewer,reason:reason||(viewer?'This workspace is read-only. You can inspect a range, but cannot save annotations or selections.':'')}
 };
}
