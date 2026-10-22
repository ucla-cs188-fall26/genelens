import React,{useSyncExternalStore} from 'react';
import {actionStatusText,recoveryFor} from '../shared/action-status.js';
import WorkspaceCommandButton from './WorkspaceCommandButton.jsx';
export default function WorkspaceQuietStatus({statusProps,commands,readOnly,replaying,following,evidence=[]}){
 const p=statusProps,snapshot=useSyncExternalStore(p.actionStatus.subscribe,p.actionStatus.getSnapshot,p.actionStatus.getSnapshot),incomplete=evidence.filter(track=>['loading','partial','retrying','failed','cancelled','unavailable'].includes(track.status));
 const attention=p.busy||snapshot.pending||recoveryFor(snapshot,p.statusIdentity)||p.draftPending||p.viewDirty?.current||!p.online||p.syncPaused||p.syncError||['waiting','retrying','exhausted','permanent'].includes(p.retryState);
 if(!attention&&!readOnly&&!replaying&&!following&&!incomplete.length)return null;
 return <aside className="workspace-quiet-status" aria-label="Workspace attention"><span role="status">{attention?(p.syncPaused?'Syncing paused · local drafts retained':actionStatusText(snapshot,{identity:p.statusIdentity,busy:p.busy,draftPending:p.draftPending,viewDirty:p.viewDirty?.current,online:p.online,networkOnline:typeof navigator==='undefined'?true:navigator.onLine})):null}{readOnly?' · Read-only':''}{replaying?' · Replay':''}{following?' · Following collaborator':''}{incomplete.length?` · ${incomplete.length} evidence layers incomplete`:''}{p.syncError?' · '+p.syncError:''}</span><WorkspaceCommandButton commandId="workspace.status" commands={commands} label="Status and recovery"/>{incomplete.length>0&&<WorkspaceCommandButton commandId="settings.layers" commands={commands} label="Evidence status"/>}</aside>;
}
