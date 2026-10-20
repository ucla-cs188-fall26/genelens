/** One deliberate discovery per original submission/reconciliation outcome.
 * The existing registry owns monitoring/pause/coalescing; never resume it here.
 * Monitoring failure is separate from an immutable computation outcome. */
export async function refreshGenerationHistory({workspaceId,scope,readContext,service,onStatus}){
 const owns=()=>{const current=readContext();return current?.key===scope&&current.allowed===true;};
 if(!owns())return;
 try{
  const snapshot=await service.refresh(workspaceId);
  if(owns())onStatus(snapshot?.monitoringPaused?null:snapshot?.error?`Generation history refresh unavailable: ${snapshot.error}. Original request identity and any recorded result are retained.`:null);
 }catch(error){if(owns())onStatus(`Generation history refresh unavailable: ${error.message}. Original request identity and any recorded result are retained.`);}
}
