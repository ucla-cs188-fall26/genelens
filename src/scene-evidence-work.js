import { projectionWorkControl } from '../shared/projection-work.js';
import { evidenceOverlaps } from '../shared/evidence-boundary.js';
import { isSignalTrack, signalMaximumWork, projectSignalWork, projectIntervalsWork } from './track-projection.js';
export const sameKey = (a, b) => a === b || Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
function* matchIndex(records, control) {
  const ids = new Map(),
    all = new Map(),
    idless = new Map();
  const add = (map, record, index) => {
    const name = record.name,
      start = record.recordStart ?? record.start;
    if (name !== name || start !== start) return;
    let positions = map.get(name);
    if (!positions) {
      positions = new Map();
      map.set(name, positions);
    }
    if (!positions.has(start)) positions.set(start, index);
  };
  for (let index = 0; index < records.length; index++) {
    const checkpoint = control.step('scene-selection-index');
    if (checkpoint) {
      yield checkpoint;
      control.check();
    }
    if (!(index in records)) continue;
    const record = records[index];
    if (!record) continue;
    if (record.id && !ids.has(record.id)) ids.set(record.id, index);
    add(all, record, index);
    if (!record.id) add(idless, record, index);
  }
  return selected => {
    if (!selected) return -1;
    const name = selected.name,
      start = selected.recordStart ?? selected.start;
    const fallback = name !== name || start !== start ? undefined : (selected.id ? idless : all).get(name)?.get(start),
      exact = selected.id ? ids.get(selected.id) : undefined;
    return exact === undefined ? fallback ?? -1 : fallback === undefined ? exact : Math.min(exact, fallback);
  };
}
export function* sceneProjectionWork(track, input, options) {
  const control = projectionWorkControl(options);
  control.check();
  yield control.flush('scene-source-start');
  control.check();
  const scaleTrack = input.scaleTrack ?? track;
  function* readMaximum() {
    if (input.maximumProvided) return input.maximumValue;
    return yield* signalMaximumWork(scaleTrack.features, scaleTrack, options);
  }
  // Molecule's original all-track maxima ran before filtering. The standalone
  // reader computed its maximum after projection unless supplied explicitly.
  let maximum;
  if (input.maximaById) maximum = yield* readMaximum();
  let features = input.displayedGuides ? track.features : track.features || [];
  if (input.displayedGuides && track.presentation === 'guide-binding-sites') {
    const ids = new Set();
    for (const item of input.displayedGuides) {
      const checkpoint = control.step('scene-guide-index');
      if (checkpoint) {
        yield checkpoint;
        control.check();
      }
      if (item.runId === track.runId) ids.add(item.g.id);
    }
    if (Array.isArray(features) && Object.getPrototypeOf(features) === Array.prototype && !Object.hasOwn(features, 'filter')) {
      const retained = [];
      for (let index = 0, length = features.length; index < length; index++) {
        const checkpoint = control.step('scene-guide-filter');
        if (checkpoint) {
          yield checkpoint;
          control.check();
        }
        if (index in features && !ids.has(features[index].sourceRecordId)) retained.push(features[index]);
      }
      features = retained;
    } else {
      yield control.flush('scene-before-custom-filter');
      control.check();
      features = features.filter(feature => !ids.has(feature.sourceRecordId));
      yield control.flush('scene-after-custom-filter');
      control.check();
    }
  }
  const sourceEnd = track.viewportCoverage?.sourceEnd,
    visible = [];
  for (const feature of features) {
    const checkpoint = control.step('scene-visible-record');
    if (checkpoint) {
      yield checkpoint;
      control.check();
    }
    if (!feature.mappedSegments) {
      if (evidenceOverlaps(feature, input.min, input.max, sourceEnd)) visible.push(feature);
      continue;
    }
    for (const segment of feature.mappedSegments) {
      const checkpoint = control.step('scene-visible-fragment');
      if (checkpoint) {
        yield checkpoint;
        control.check();
      }
      const start = Object.prototype.propertyIsEnumerable.call(segment, 'start') ? segment.start : feature.start,
        end = Object.prototype.propertyIsEnumerable.call(segment, 'end') ? segment.end : feature.end;
      if (evidenceOverlaps({
        start,
        end
      }, input.min, input.max, sourceEnd)) visible.push({
        ...feature,
        ...segment,
        recordStart: feature.start,
        recordEnd: feature.end
      });
    }
  }
  const signal = isSignalTrack(track),
    projected = signal ? yield* projectSignalWork(visible, input.min, input.max, input.limit, options) : yield* projectIntervalsWork(visible, input.min, input.max, input.limit, {
      sourceEnd
    }, options);
  if (!input.maximaById) maximum = yield* readMaximum();
  const visibleIndex = yield* matchIndex(visible, control),
    projectedIndex = yield* matchIndex(projected, control);
  control.check();
  return {
    track,
    visible,
    projected,
    signal,
    maximum,
    visibleIndex,
    projectedIndex
  };
}
export function selectionSignature(projection, selected) {
  const exact = projection.visibleIndex(selected),
    injected = exact >= 0 && projection.projectedIndex(projection.visible[exact]) < 0;
  return [injected ? exact : -1, injected ? 0 : projection.projectedIndex(selected)];
}
export function* sceneSelectionWork(projection, signature, limit, fullOverflow, options) {
  const control = projectionWorkControl(options);
  control.check();
  yield control.flush('scene-selection-start');
  control.check();
  const {
      track,
      visible,
      projected,
      signal,
      maximum
    } = projection,
    [injected, selectedIndex] = signature;
  const length = projected.length + (injected >= 0 ? 1 : 0),
    at = index => injected >= 0 ? index === 0 ? visible[injected] : projected[index - 1] : projected[index];
  const integer = value => {
    const number = Number(value);
    return Number.isNaN(number) ? 0 : Math.trunc(number);
  };
  function* slice(start, end) {
    const result = [],
      bound = value => value < 0 ? Math.max(length + value, 0) : Math.min(value, length),
      a = bound(integer(start)),
      b = bound(integer(end));
    for (let index = a; index < b; index++) {
      const checkpoint = control.step('scene-selection-members');
      if (checkpoint) {
        yield checkpoint;
        control.check();
      }
      result.push(at(index));
    }
    return result;
  }
  const features = selectedIndex >= limit ? [at(selectedIndex), ...(yield* slice(0, limit - 1))] : yield* slice(0, limit);
  const overflow = length > limit ? yield* slice(fullOverflow ? 0 : limit, length) : [];
  control.check();
  const output={
    ...track,
    signal,
    maximum,
    features,
    overflow,
    truncated: track.truncated || length > limit,
    visibleCount: visible.length
  };
  // These are owned selection containers. Never freeze borrowed source rows.
  if(signal){Object.freeze(features);Object.freeze(output);}
  return output;
}
