import {useSyncExternalStore} from 'react';
import {actionStatusText,recoveryFor} from '../shared/action-status.js';

export function ActionStatusText({store,viewDirtyRef,...options}) {
  const status=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  if(options.syncPaused)return 'Syncing paused · local drafts retained';
  return actionStatusText(status,{...options,viewDirty:viewDirtyRef?.current??options.viewDirty,networkOnline:typeof navigator==='undefined'?true:navigator.onLine});
}

// Only the recovery inventory subscribes; changing a count must not rerender
// the scene, editor or scientific analysis owner. App still supplies identity.
export function RecoveryInventory({store,identity,children}) {
  const status=useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot);
  return children(recoveryFor(status,identity));
}
