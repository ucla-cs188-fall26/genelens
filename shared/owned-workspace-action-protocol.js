// Static wire/method names only. A protocol entry carries no source authority:
// every native response still needs its exact private constructor and parent.
const has=Object.hasOwn,freeze=Object.freeze;
const declarations=[
 ['browse','beginMetadataAction','prepareMetadataActionWorkspace','readMetadataAction','compact','source-parent','current-full'],
 ['bookmark','beginMetadataAction','prepareMetadataActionWorkspace','readMetadataAction','compact','source-parent','current-full'],
 ['removeBookmark','beginMetadataAction','prepareMetadataActionWorkspace','readMetadataAction','compact','source-parent','current-full'],
 ['rename','beginMetadataAction','prepareMetadataActionWorkspace','readMetadataAction','compact','source-parent','current-full'],
 ['analysis','beginMetadataAction','prepareMetadataActionWorkspace','readMetadataAction','compact','source-parent','current-full'],
 ['research','beginMetadataAction','prepareMetadataActionWorkspace','readMetadataAction','compact','source-parent','current-full'],
 ['track','beginCurrentWorkspaceAction','prepareWorkspaceActionWorkspace','readCurrentWorkspaceAction','workspace','current-request'],
 ['removeTrack','beginCurrentWorkspaceAction','prepareWorkspaceActionWorkspace','readCurrentWorkspaceAction','workspace','current-request'],
 ['restore','beginCurrentWorkspaceAction','prepareWorkspaceActionWorkspace','readCurrentWorkspaceAction','workspace','current-request'],
 ['load','beginLoadAction','prepareWorkspaceActionWorkspace','readWorkspaceAction','workspace','current-request'],
 ['edit','beginWorkspaceAction','prepareWorkspaceActionWorkspace','readWorkspaceAction','workspace','source-parent','current-full'],
 ['view','beginViewAction','prepareViewActionWorkspace','readViewAction','compact','source-parent','current-full'],
 ['selection','beginSelectionAction','prepareSelectionActionWorkspace','readSelectionAction','compact','source-parent','current-full'],
 ['annotation','beginAnnotationAction','prepareAnnotationActionWorkspace','readAnnotationAction','compact','source-parent','current-full'],
 ['overlay','beginOverlayAction','prepareOverlayActionWorkspace','readOverlayAction','compact','source-parent','current-full'],
 ['freeformAnnotation','beginFreeformAction','prepareFreeformActionWorkspace','readFreeformAction','compact','source-parent','current-full'],
 ['removeFreeformAnnotation','beginFreeformAction','prepareFreeformActionWorkspace','readFreeformAction','compact','source-parent','current-full'],
 ['removeAnnotation','beginRemoveAnnotationAction','prepareRemoveAnnotationActionWorkspace','readRemoveAnnotationAction','compact','source-parent','current-full'],
 ['updateAnnotation','beginAnnotationMutationAction','prepareAnnotationMutationWorkspace','readAnnotationMutationAction','compact','source-parent','current-full'],
 ['restoreAnnotation','beginAnnotationMutationAction','prepareAnnotationMutationWorkspace','readAnnotationMutationAction','compact','source-parent','current-full'],
];
const actions=Object.create(null),headers=Object.create(null);
for(const [type,begin,prepare,read,mode='compact',origin='source-parent',fallback]of declarations){const entry=freeze({type,header:type+'-v1',begin,prepare,read,mode,origin,fallback:fallback??null});actions[type]=entry;headers[entry.header]=entry;}
freeze(actions);freeze(headers);
export const OWNED_WORKSPACE_ACTION_TYPES=freeze(Object.keys(actions));
export function ownedWorkspaceActionProtocol(type){return typeof type==='string'&&has(actions,type)?actions[type]:null;}
export function ownedWorkspaceActionHeader(header){return typeof header==='string'&&has(headers,header)?headers[header]:null;}

// Committed history also includes inverse batches, conflicts and scientific jobs. Read-only
// declaration never admits a client batch mutation through /events.
const batchEvent=freeze({type:'batch',mode:'workspace'}),conflictResolutionEvent=freeze({type:'conflictResolution',mode:'workspace'}),trainingEvent=freeze({type:'training',mode:'workspace'}),generationEvent=freeze({type:'generation',mode:'workspace'});
export function ownedWorkspaceEventProtocol(type){return type==='batch'?batchEvent:type==='conflictResolution'?conflictResolutionEvent:type==='training'?trainingEvent:type==='generation'?generationEvent:ownedWorkspaceActionProtocol(type);}
