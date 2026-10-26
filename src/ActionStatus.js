import {useSyncExternalStore} from 'react';
import {actionStatusText,recoveryFor} from '../shared/action-status.js';
import {useRecoveryOverview} from './recovery-overview-context.js';

export function ActionStatusText({store,viewDirtyRef,...options}) {
  const status=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  const overview=useRecoveryOverview();
  if(options.syncPaused)return 'Syncing paused · local drafts retained';
  if(!options.busy&&!status.pending&&!(viewDirtyRef?.current??options.viewDirty)&&overview?.snapshot.attention)return overview.snapshot.status==='ready'?'Recovery requires attention · original outcomes retained':'Recovery inventory incomplete · review retained originals';
  if(!options.busy&&!status.pending&&!(viewDirtyRef?.current??options.viewDirty)&&overview?.snapshot.groups.saving.items.length)return 'Original operations pending · delivery or acknowledgment not confirmed';
  return actionStatusText(status,{...options,viewDirty:viewDirtyRef?.current??options.viewDirty,networkOnline:typeof navigator==='undefined'?true:navigator.onLine});
}

// Only the recovery inventory subscribes; changing a count must not rerender
// the scene, editor or scientific analysis owner. App still supplies identity.
export function RecoveryInventory({store,identity,children}) {
  const status=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  return children(recoveryFor(status,identity));
}
