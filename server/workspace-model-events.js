// One canonical recorder shared by manual and automatic scientific jobs.
// Persistence and broadcast remain injected application lifecycle owners.
export function createWorkspaceModelEventRecorder({applyAction,reconcileComputationJob,save,broadcast,randomUUID,now}) {
  return async function recordModelEvent(w, user, type, payload) {
    if (type === 'training') reconcileComputationJob(w, payload);
    const event = {
      id: randomUUID(),
      type,
      payload,
      userId: user.id,
      userName: user.name,
      color: user.color,
      time: now(),
      revision: w.revision + 1,
    };
    w.state = applyAction(w.state, event);
    w.events.push(event);
    w.revision++;
    w.updatedAt = event.time;
    const packet={type:'event',event:structuredClone(event),revision:event.revision};
    await save({ workspaceIds: [w.id] });
    broadcast(w.id,packet);
  };
}
