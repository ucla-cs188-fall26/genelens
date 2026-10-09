import crypto from 'node:crypto';
import { canonicalInput } from '../shared/analysis-run.js';

export const MAX_STATUS_HISTORY = 64;
export function jobInputHash(input) { return crypto.createHash('sha256').update(canonicalInput(input)).digest('hex'); }

// These are observations, not claimed provider event times. Never reconstruct
// unobserved legacy transitions from createdAt/updatedAt or the latest status.
export function observeJobStatus(record, { source = 'local', providerStatus = null, at = Date.now() } = {}) {
  record.statusHistory ||= [];
  record.statusHistoryOmitted ||= 0;
  record.snapshotObservedAt = at;
  const entry = { status: record.status, providerStatus, observedAt: at, source, jobId: record.remoteId || record.jobId || null, cancellationStatus:record.cancellation?.status||null, error: record.error || record.pollError ? String(record.error || record.pollError).slice(0,2048) : null };
  const previous = record.statusHistory.at(-1);
  if (previous && ['status','providerStatus','jobId','error','cancellationStatus'].every(key => previous[key] === entry[key])) return false;
  record.statusHistory.push(entry);
  if (record.statusHistory.length > MAX_STATUS_HISTORY) {
    // Retain the first observation and newest transitions; make the gap explicit.
    const removed = record.statusHistory.length - MAX_STATUS_HISTORY;
    record.statusHistory.splice(1, removed);
    record.statusHistoryOmitted += removed;
  }
  record.statusHistorySemantics = 'Observed snapshots only; earlier or intervening provider states may be unavailable.';
  return true;
}
