import {retryAfterMilliseconds} from '../shared/evidence-transport-retry.js';
import {isWorkspaceSourceRetirement,workspacePublicationConflictResolutionTransport,workspacePublicationLegacyUndoTransport,workspacePublicationCurrentFullTransport,workspacePublicationTracksTransport,workspacePublicationImportTransport,workspacePublicationImportHandoffRequest,workspacePublicationCopyTransport,workspacePublicationDocumentTransport,workspacePublicationBirthTransport,workspacePublicationSignal,workspacePublicationActionTransport,workspacePublicationActionType,beginWorkspacePublicationTransport,finishWorkspacePublicationFetchFailure,readWorkspacePublicationResponse} from './owned-workspace-publication.js';

// A broad check/wait retirement brand alone is not a causal VIEW cancellation.
// Only the exact first private reason on this original action signal qualifies.
function viewCancellation(error,view,signal){return view&&isWorkspaceSourceRetirement(error)&&!(signal?.aborted&&error===signal.reason)?new DOMException(error.message,'AbortError'):error;}

export async function api(url, body, options = {}) {
  const publication=Object.getOwnPropertyDescriptor(options,'workspacePublication')?.value;
  const sourceSignal=publication===undefined?null:workspacePublicationSignal(publication),transport=sourceSignal?new AbortController():null;
  const typedView=publication!==undefined&&workspacePublicationActionType(publication)==='view';
  const abortHeaders=()=>transport.abort(sourceSignal.aborted?sourceSignal.reason:options.signal?.reason);
  if(transport){sourceSignal.addEventListener('abort',abortHeaders);options.signal?.addEventListener('abort',abortHeaders);if(sourceSignal.aborted||options.signal?.aborted)abortHeaders();}
  let r,fetchAttempted=false;
  try{if(publication!==undefined)beginWorkspacePublicationTransport(publication,{url,body});const requestOptions={
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json",...(publication!==undefined&&workspacePublicationImportHandoffRequest(publication)?{'X-BioLens-Import-Handoff':workspacePublicationImportHandoffRequest(publication)}:{}),...(publication!==undefined&&workspacePublicationBirthTransport(publication)?{'X-BioLens-Owned-Source':'birth-v1'}:{}),...(publication!==undefined&&workspacePublicationDocumentTransport(publication)?{'X-BioLens-Owned-Source':'document-v1'}:{}),...(publication!==undefined&&workspacePublicationCopyTransport(publication)?{'X-BioLens-Owned-Source':'copy-v1'}:{}),...(publication!==undefined&&workspacePublicationImportTransport(publication)?{'X-BioLens-Owned-Source':'import-v1'}:{}),...(publication!==undefined&&workspacePublicationTracksTransport(publication)?{'X-BioLens-Owned-Source':'tracks-v1'}:{}),...(publication!==undefined&&workspacePublicationCurrentFullTransport(publication)?{'X-BioLens-Owned-Source':'current-action-v1'}:{}),...(publication!==undefined&&workspacePublicationConflictResolutionTransport(publication)?{'X-BioLens-Owned-Source':'conflict-resolution-v1'}:{}),...(publication!==undefined&&workspacePublicationLegacyUndoTransport(publication)?{'X-BioLens-Owned-Action':'legacy-undo-v1'}:{}),...(publication!==undefined&&workspacePublicationActionTransport(publication)?{'X-BioLens-Owned-Action':workspacePublicationActionType(publication)+'-v1'}:{}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(transport?{signal:transport.signal}:options.signal ? {signal:options.signal} : {}),
  };fetchAttempted=true;r=await fetch("/api"+url,requestOptions);}catch(error){if(publication!==undefined)finishWorkspacePublicationFetchFailure(publication);if(fetchAttempted&&error&&typeof error==='object'&&error.name!=='AbortError')error.transportFailure=true;throw viewCancellation(error,typedView,sourceSignal);}
  finally{if(transport){sourceSignal.removeEventListener('abort',abortHeaders);options.signal?.removeEventListener('abort',abortHeaders);}}
  let j;
  try{j=publication===undefined?await r.json():await readWorkspacePublicationResponse(r,publication,{signal:options.signal,onCancelledCleanup:()=>transport.abort()});}catch(error){
    if(error?.name==='AbortError')throw viewCancellation(error,typedView,sourceSignal);
    if(r.ok){if(error?.name==='TypeError')error.transportFailure=true;throw error;}
    // A failed native error decode must not obscure an actual HTTP failure or
    // turn an unqualified proxy body into a workspace/conflict candidate.
    j=publication===undefined?{}:{error:`Workspace request failed (HTTP ${r.status}).`};
  }
  if (!r.ok) {
    const error = new Error(j?.error || "Request failed");
    error.workspace = j?.workspace;
    error.conflict = j?.conflict;
    error.status = r.status;
    error.retryAfterMs=retryAfterMilliseconds(r.headers?.get?.('retry-after'));
    throw error;
  }
  return j;
}
export function download(name, text, type = "application/json") {
  const a = document.createElement("a"),
    url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
