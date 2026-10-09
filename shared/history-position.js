function recordedTime(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && time >= 0 ? time : null;
}

/** A history position is an event count, not the current workspace revision.
 * Missing historical metadata remains unavailable; never use the current clock. */
export function historyPosition(work, count) {
  if (count === null) return null;
  const valid = Number.isSafeInteger(count) && count >= 0 && count <= (work.events?.length || 0);
  const event = valid && count > 0 ? work.events[count - 1] : null;
  const revision = valid && count === 0 ? 0 : Number.isSafeInteger(event?.revision) && event.revision >= 0 ? event.revision : null;
  const at = valid ? recordedTime(count === 0 ? work.createdAt : event?.time) : null;
  return {key: JSON.stringify([work.id, count, event?.id ?? null, revision, at]), revision, at};
}
