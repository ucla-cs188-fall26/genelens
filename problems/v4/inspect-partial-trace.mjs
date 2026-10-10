import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

// Retain only syntactically complete objects. Never repair a truncated event or
// promote a retained prefix to a complete trace (trace order need not be time order).
export function tracePrefix(text) {
  const header = /^\s*\{\s*"traceEvents"\s*:\s*\[/.exec(text);
  if (!header) throw new Error('Expected traceEvents as first field');
  const events = [];
  let i = header[0].length;
  while (i < text.length) {
    while (/\s/.test(text[i] ?? '') && i < text.length) i++;
    if (i === text.length || text[i] === ']') break;
    if (events.length) {
      if (text[i++] !== ',') throw new Error('Expected event separator');
      while (i < text.length && /\s/.test(text[i])) i++;
      if (i === text.length) break;
    }
    if (text[i] !== '{') throw new Error('Expected event object');
    const start = i;
    let depth = 0, quoted = false, escaped = false, complete = false;
    for (; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (escaped) escaped = false;
        else if (c === '\\') escaped = true;
        else if (c === '"') quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === '{' || c === '[') depth++;
      else if (c === '}' || c === ']') {
        if (--depth === 0) { i++; complete = true; break; }
      }
    }
    if (!complete) break;
    events.push(JSON.parse(text.slice(start, i)));
  }
  return events;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = JSON.parse(await readFile(process.argv[2], 'utf8'));
  const attachments = [];
  function walk(x) {
    if (!x || typeof x !== 'object') return;
    attachments.push(...(x.attachments || []));
    for (const [key, value] of Object.entries(x)) if (key !== 'attachments') {
      if (Array.isArray(value)) value.forEach(walk); else walk(value);
    }
  }
  walk(report);
  const attachment = attachments.find(a => a.name === 'browser-timeline-trace-partial');
  if (!attachment?.body) throw new Error('Missing inline partial trace');
  const events = tracePrefix(Buffer.from(attachment.body, 'base64').toString('utf8'));
  const gpuThreads = events.filter(e => e.name === 'thread_name' && e.args?.name === 'CrGpuMain');
  const gpuEvents = events.filter(e => gpuThreads.some(t => t.pid === e.pid && t.tid === e.tid));
  const names = new Map();
  for (const e of gpuEvents) names.set(e.name, (names.get(e.name) || 0) + 1);
  const firstInputWindows = events.filter(e => /^biolens-operation:(Studio|Immersive)-key-0:trusted-event$/.test(e.name)).map(mark => ({
    marker: mark.name,
    // Marker-relative overlap only: this is not a paired EventTiming interval.
    gpuSlices: gpuEvents.filter(e => e.ph === 'X' && e.dur >= 1000 && e.ts < mark.ts + 100000 && e.ts + e.dur > mark.ts)
      .map(e => ({name:e.name, startMs:(e.ts-mark.ts)/1000, wallMs:e.dur/1000, threadCpuMs:Number.isFinite(e.tdur)?e.tdur/1000:null}))
  }));
  console.log(JSON.stringify({complete: false, retainedEvents: events.length,
    operationMarks: events.filter(e => e.name?.startsWith('biolens-operation:')).map(e => ({name:e.name, ts:e.ts})),
    gpuThreads, gpuEventNames: [...names].sort((a,b) => b[1]-a[1]), firstInputWindows,
    limitations: 'Prefix evidence only. Missing events are unknown, not absent work. No complete interaction or performance acceptance claim.'}, null, 2));
}
