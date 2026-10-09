import { canonicalInput } from './analysis-run.js';
/** A matching camera alone does not acknowledge newer cards, strand or layout. */
export function viewAcknowledged(pending, saved) {
  return Object.keys(pending).every(key => canonicalInput(pending[key]) === canonicalInput(saved?.[key]));
}
