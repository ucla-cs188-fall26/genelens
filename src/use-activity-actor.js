import {useSyncExternalStore} from 'react';
import {workspaceFieldStore} from './workspace-field-owner.js';

export function useActivityActor(actorId){
  const epoch=useSyncExternalStore(workspaceFieldStore.subscribeActor,workspaceFieldStore.actorVersion,workspaceFieldStore.actorVersion);
  return {epoch,available:workspaceFieldStore.actorAvailable(actorId)};
}
export function activityActorCurrent(actorId,epoch){
  return workspaceFieldStore.actorAvailable(actorId)&&workspaceFieldStore.actorVersion()===epoch;
}
