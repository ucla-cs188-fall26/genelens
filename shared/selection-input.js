/** Parse sequence-local, one-based inclusive intervals into canonical half-open targets. */
export function parseIntervalSelection(text, length) {
  if (typeof text !== 'string' || text.length > 4000 || !Number.isSafeInteger(length) || length < 0) throw new Error('Enter intervals within the loaded working sequence.');
  const parts = text.split(',');
  if (!text.trim() || parts.length > 100) throw new Error('Enter 1–100 intervals, such as 1-3, 6-8.');
  const intervals = parts.map(part => {
    const match = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(part);
    if (!match) throw new Error('Use comma-separated inclusive ranges, such as 1-3, 6-8.');
    const first = Number(match[1]), last = Number(match[2] || match[1]);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last > length) throw new Error(`Intervals must use bases 1–${length}, with the first base before the last.`);
    return { start: first - 1, end: last };
  }).sort((left, right) => left.start - right.start);
  if (intervals.some((interval, index) => index > 0 && interval.start < intervals[index - 1].end)) throw new Error('Intervals must not overlap; select each base only once.');
  return intervals;
}
