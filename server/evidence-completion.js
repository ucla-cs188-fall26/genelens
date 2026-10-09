import { recordFingerprint } from '../shared/evidence.js';

// Bounded subdivision: seven requests maximum, with explicit unresolved coverage.
// Identical rows retain their multiplicity, but overlapping child tiles do not
// multiply a source row merely because it spans a tile boundary.
export async function completeEvidence(start, end, fetchRows, depth = 0) {
  const page = await fetchRows(start, end);
  if (!page.truncated || depth >= 2 || end - start <= 1) return page;
  const midpoint = Math.floor((start + end) / 2);
  try {
    const children = [];
    for (const [a, b] of [[start, midpoint], [midpoint, end]]) children.push(await completeEvidence(a, b, fetchRows, depth + 1));
    if (page.response?.dataTime && children.some(child => child.response?.dataTime && child.response.dataTime !== page.response.dataTime)) return { ...page, truncated: true, completionError: 'Source version changed during completion; retained original partial snapshot.' };
    const union = new Map();
    for (const child of children) {
      const counts = new Map();
      for (const row of child.rows) {
        const key = recordFingerprint(row), group = counts.get(key) || [];
        group.push(row); counts.set(key, group);
      }
      for (const [key, group] of counts) if (group.length > (union.get(key)?.length || 0)) union.set(key, group);
    }
    return { ...page, rows: [...union.values()].flat(), truncated: children.some(child => child.truncated), completionRequests: 1 + children.reduce((count, child) => count + (child.completionRequests || 1), 0) };
  } catch (error) {
    return { ...page, truncated: true, completionError: error.message };
  }
}
