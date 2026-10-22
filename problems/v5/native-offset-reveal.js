// Standalone diagnostic only. No product editor or fallback positioning policy.
export async function revealNativeOffset(node, target, {isCurrent} = {}) {
  const started = performance.now();
  const original = {
    value: node.value, start: node.selectionStart, end: node.selectionEnd,
    direction: node.selectionDirection, active: document.activeElement,
  };
  const observations = [];
  let scrollWrites = 0;
  let content = null;
  let timer;
  let frame;
  const stop = reason => { throw new Error(reason); };
  function guard() {
    if (performance.now() - started >= 5000) stop('deadline');
    if (!node.isConnected || typeof isCurrent !== 'function' || !isCurrent()
      || node.value !== original.value || node.selectionStart !== original.start
      || node.selectionEnd !== original.end || node.selectionDirection !== original.direction
      || document.activeElement !== original.active) stop('owner-or-native-state-changed');
  }
  function bounds() {
    guard();
    const box = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    const padding = ['paddingLeft', 'paddingRight', 'paddingTop', 'paddingBottom']
      .map(key => Number.parseFloat(style[key]));
    if (!padding.every(Number.isFinite)) stop('invalid-padding');
    const [left, right, top, bottom] = padding;
    content = {
      left: box.left + node.clientLeft + left,
      right: box.left + node.clientLeft + node.clientWidth - right,
      top: box.top + node.clientTop + top,
      bottom: box.top + node.clientTop + node.clientHeight - bottom,
    };
    if (content.right - content.left <= 2 || content.bottom - content.top <= 2)
      stop('empty-content-box');
    return content;
  }
  function hit(x, y) {
    guard();
    if (observations.length >= 256) stop('hit-test-budget');
    const position = document.caretPositionFromPoint?.(x, y);
    const rect = position?.getClientRect?.();
    const observation = {
      x, y, scrollTop: node.scrollTop, offset: position?.offset ?? null,
      nodeIsTextarea: position?.offsetNode === node,
      rect: rect ? {left: rect.left, right: rect.right, top: rect.top,
        bottom: rect.bottom, width: rect.width, height: rect.height} : null,
    };
    observations.push(observation);
    if (!observation.nodeIsTextarea || !Number.isInteger(observation.offset)
      || observation.offset < 0 || observation.offset > original.value.length
      || !rect || !Object.values(observation.rect).every(Number.isFinite))
      stop('unsupported-native-caret');
    return observation;
  }
  async function scroll(top) {
    guard();
    if (scrollWrites >= 22) stop('scroll-budget');
    scrollWrites++;
    node.scrollTop = top;
    await new Promise(resolve => { frame = requestAnimationFrame(resolve); });
    frame = null;
    guard();
  }
  function row(y) {
    const box = bounds();
    const first = hit(box.left + 1, y);
    const last = hit(box.right - 1, y);
    if (first.offset > last.offset) stop('nonmonotonic-native-row');
    return {first, last};
  }
  function locate() {
    const box = bounds();
    let low = box.top + 1;
    let high = box.bottom - 1;
    let chosen = null;
    for (let round = 0; round < 16; round++) {
      const y = (low + high) / 2;
      const sample = row(y);
      if (target < sample.first.offset) high = y;
      else if (target > sample.last.offset) low = y;
      else { chosen = {y, ...sample}; break; }
    }
    if (!chosen) return null;
    let left = box.left + 1;
    let right = box.right - 1;
    for (const edge of [chosen.first, chosen.last])
      if (edge.offset === target) return edge;
    for (let round = 0; round < 24; round++) {
      const x = (left + right) / 2;
      const sample = hit(x, chosen.y);
      if (sample.offset === target) return sample;
      if (sample.offset < target) left = x;
      else right = x;
    }
    return null;
  }
  async function search() {
    guard();
    if (!Number.isInteger(target) || target < 0 || target > original.value.length)
      stop('invalid-target');
    let low = 0;
    let high = Math.max(0, node.scrollHeight - node.clientHeight);
    for (let round = 0; round < 20; round++) {
      const box = bounds();
      const first = row(box.top + 1).first;
      const last = row(box.bottom - 1).last;
      if (first.offset > last.offset) stop('nonmonotonic-visible-span');
      if (target >= first.offset && target <= last.offset) {
        const caret = locate();
        if (!caret) stop('exact-native-offset-not-found');
        bounds();
        if (caret.rect.top < content.top || caret.rect.bottom > content.bottom)
          stop('native-caret-not-fully-visible');
        guard();
        return {revealed: true, target, caret, content};
      }
      const previous = node.scrollTop;
      if (target < first.offset) high = previous;
      else low = previous;
      // Endpoints are native scroll bounds, not inferred text rows.
      const next = round === 0 ? (target < first.offset ? low : high) : (low + high) / 2;
      if (next === previous) stop('scroll-search-stalled');
      await scroll(next);
    }
    stop('scroll-search-budget');
  }
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('deadline')), 5000);
    });
    const result = await Promise.race([search(), deadline]);
    return {...result, hitTests: observations.length, scrollWrites, observations};
  } catch (error) {
    return {revealed: false, target, reason: error.message, content,
      hitTests: observations.length, scrollWrites, observations};
  } finally {
    clearTimeout(timer);
    if (frame !== null && frame !== undefined) cancelAnimationFrame(frame);
  }
}
