import React,{useSyncExternalStore} from 'react';
import {actionStatusText,recoveryFor} from '../shared/action-status.js';
import WorkspaceCommandButton from './WorkspaceCommandButton.jsx';
export default function WorkspaceQuietStatus({statusProps,commands,readOnly,replaying,following,evidence=[]}){
 const p=statusProps,snapshot=useSyncExternalStore(p.actionStatus.subscribe,p.actionStatus.getSnapshot,p.actionStatus.getSnapshot),incomplete=evidence.filter(track=>['waiting','loading','partial','retrying','failed','cancelled','unavailable','unsupported'].includes(track.status)||track.completeness?.complete===false);
 const retryAttention=['waiting-intent','waiting','retrying','exhausted','permanent'].includes(p.retryState);
 const attention=p.busy||snapshot.pending||recoveryFor(snapshot,p.statusIdentity)||p.draftPending||p.viewDirty?.current||!p.online||p.syncPaused||p.syncError||retryAttention;
 const message=p.syncError?`Sync requires attention: ${p.syncError}`:p.syncPaused?'Syncing paused · local drafts retained':retryAttention?'Save recovery pending · local operations retained':attention?actionStatusText(snapshot,{identity:p.statusIdentity,busy:p.busy,draftPending:p.draftPending,viewDirty:p.viewDirty?.current,online:p.online,networkOnline:typeof navigator==='undefined'?true:navigator.onLine}):null;
 if(!attention&&!readOnly&&!replaying&&!following&&!incomplete.length)return null;
 return <aside className="workspace-quiet-status" aria-label="Workspace attention"><span role="status">{[message,readOnly&&'Read-only',replaying&&'Replay',following&&'Following collaborator',incomplete.length>0&&`${incomplete.length} evidence layers incomplete`].filter(Boolean).join(' · ')}</span><WorkspaceCommandButton commandId="workspace.status" commands={commands} label="Status and recovery"/>{incomplete.length>0&&<WorkspaceCommandButton commandId="settings.layers" commands={commands} label="Evidence status"/>}</aside>;
}
