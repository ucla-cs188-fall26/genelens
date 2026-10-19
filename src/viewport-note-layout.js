/** Presentation-only clearance; never changes the captured ink anchor. */
export function viewportNoteBottomInset(surface, rail) {
  if (!surface || !rail) return 0;
  const values = [surface.left, surface.right, surface.top, surface.bottom, rail.left, rail.right, rail.top, rail.bottom];
  if (!values.every(Number.isFinite)) return 0;
  const width = surface.right - surface.left;
  if (width <= 0 || surface.bottom <= surface.top || rail.right - rail.left < width / 2 || rail.bottom <= rail.top) return 0;
  if (rail.right <= surface.left || rail.left >= surface.right || rail.bottom <= surface.top || rail.top >= surface.bottom) return 0;
  return Math.max(0, surface.bottom - Math.max(surface.top, rail.top) + 8);
}
