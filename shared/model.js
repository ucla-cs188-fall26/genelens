export const BASE_COLORS = {
  A: "#66dfb1",
  T: "#f6b96b",
  G: "#ad9cfa",
  C: "#6bbdf7",
  N: "#87959f",
};
export const complement = (s) =>
  s
    .toUpperCase()
    .replace(
      /[ATGCN]/g,
      (b) => ({ A: "T", T: "A", G: "C", C: "G", N: "N" })[b],
    );
export const reverseComplement = (s) =>
  complement(s).split("").reverse().join("");
export function dna(s, allowEmpty = false) {
  if (
    typeof s !== "string" ||
    (!allowEmpty && !s.length) ||
    /[^ACGTN]/i.test(s) ||
    s.length > 100000
  )
    throw new Error("Use A, C, G, T or N; maximum 100,000 bases.");
  return s.toUpperCase();
}
export const initialState = () => ({
  name: "Untitled genome",
  genome: "hg38",
  chrom: "chr17",
  start: 7668400,
  end: 7668700,
  sequence: "",
  reference: "",
  source: "empty",
  annotations: [],
  tracks: [],
  overlays: {
    genes: true,
    acetylation: true,
    methylation: true,
    conservation: true,
    crispr: true,
  },
  view: { center: 7668550, span: 300, rotation: 0, sequence2d: true },
  analyses: [],
  models: [],
  designs: [],
  researchRuns: [],
});
export function applyAction(state, action) {
  const s = structuredClone(state),
    p = action.payload || {};
  switch (action.type) {
    case "edit": {
      const start = Number(p.start),
        end = Number(p.end),
        sequence = dna(p.sequence, true);
      if (
        !Number.isInteger(start) ||
        !Number.isInteger(end) ||
        start < 0 ||
        end < start ||
        end > s.sequence.length
      )
        throw new Error("Edit is outside the loaded sequence.");
      if (s.sequence.length + sequence.length - (end - start) > 100000)
        throw new Error("Sequence limit is 100,000 bases.");
      s.sequence =
        s.sequence.slice(0, start) + sequence + s.sequence.slice(end);
      const shift = sequence.length - (end - start);
      s.annotations = s.annotations
        .map((a) => ({
          ...a,
          start:
            a.start >= end
              ? a.start + shift
              : a.start > start
                ? start
                : a.start,
          end:
            a.end >= end
              ? a.end + shift
              : a.end > start
                ? start + sequence.length
                : a.end,
        }))
        .filter((a) => a.end > a.start);
      s.tracks = s.tracks.map((t) => ({
        ...t,
        features: t.features
          .map((f) => {
            const a = f.start - s.start,
              b = f.end - s.start;
            return {
              ...f,
              referenceStart: f.referenceStart ?? f.start,
              referenceEnd: f.referenceEnd ?? f.end,
              start: s.start + (a >= end ? a + shift : a > start ? start : a),
              end:
                s.start +
                (b >= end
                  ? b + shift
                  : b > start
                    ? start + sequence.length
                    : b),
            };
          })
          .filter((f) => f.end > f.start),
      }));
      s.end = s.start + s.sequence.length;
      break;
    }
    case "annotation": {
      if (
        !Number.isInteger(p.start) ||
        !Number.isInteger(p.end) ||
        p.start < 0 ||
        p.end <= p.start ||
        p.end > s.sequence.length
      )
        throw new Error("Choose a valid sequence range.");
      if (!p.label?.trim() || p.label.length > 200)
        throw new Error("Annotation requires a label (up to 200 characters).");
      s.annotations.push({
        id: action.id,
        start: p.start,
        end: p.end,
        label: p.label,
        color: /^#[\da-f]{6}$/i.test(p.color) ? p.color : "#66dfb1",
        author: action.userId,
      });
      break;
    }
    case "removeAnnotation":
      s.annotations = s.annotations.filter((a) => a.id !== p.id);
      break;
    case "overlay":
      if (
        (!(p.key in s.overlays) && !s.tracks.some((t) => t.id === p.key)) ||
        typeof p.enabled !== "boolean"
      )
        throw new Error("Unknown overlay.");
      s.overlays[p.key] = p.enabled;
      break;
    case "track":
      s.tracks = [...s.tracks.filter((t) => t.id !== p.id), p];
      s.overlays[p.id] = true;
      break;
    case "removeTrack":
      s.tracks = s.tracks.filter((t) => t.id !== p.id);
      delete s.overlays[p.id];
      break;
    case "selection":
      s.selection = {
        start: p.start,
        end: p.end,
        name: String(p.name || "").slice(0, 200),
      };
      break;
    case "view": {
      if (p.sceneLevel !== undefined && !["sequence", "chromosome", "genome"].includes(p.sceneLevel)) throw new Error("Invalid scene level.");
      if (p.camera != null && (!["position", "target"].every(key => Array.isArray(p.camera[key]) && p.camera[key].length === 3 && p.camera[key].every(value => Number.isFinite(value) && Math.abs(value) < 100000)))) throw new Error("Invalid camera view.");
      if (p.samples !== undefined) {
        if (!Array.isArray(p.samples) || p.samples.length > 256)
          throw new Error("A view gesture supports at most 256 samples.");
        let previous = -Infinity;
        for (const sample of p.samples) {
          if (!sample || !Number.isFinite(sample.time) || sample.time < previous)
            throw new Error("View samples must have ordered timestamps.");
          previous = sample.time;
          for (const key of ["center", "span", "rotation"])
            if (!Number.isFinite(sample[key]) || Math.abs(sample[key]) > 1e12)
              throw new Error("Invalid view gesture sample.");
        }
      }
      for (const k of ["center", "span", "rotation"])
        if (
          p[k] !== undefined &&
          (!Number.isFinite(p[k]) || Math.abs(p[k]) > 1e12)
        )
          throw new Error("Invalid view.");
      s.view = {
        ...s.view,
        ...Object.fromEntries(
          Object.entries(p).filter(([k]) =>
            ["center", "span", "rotation", "sequence2d", "panel", "sceneLevel", "camera"].includes(k),
          ),
        ),
      };
      s.view.span = Math.max(12, Math.min(5e9, s.view.span));
      break;
    }
    case "load": {
      s.sequence = dna(p.sequence, true);
      s.reference = s.sequence;
      s.genome = p.genome;
      s.chrom = p.chrom;
      s.start = p.start;
      s.end = p.start + s.sequence.length;
      s.source = p.source;
      s.tracks = p.tracks || [];
      s.annotations = [];
      s.view = {
        ...s.view,
        center: s.start + s.sequence.length / 2,
        span: Math.max(12, s.sequence.length),
      };
      break;
    }
    case "rename":
      if (typeof p.name !== "string" || !p.name.trim() || p.name.length > 120)
        throw new Error("Invalid name.");
      s.name = p.name.trim();
      break;
    case "analysis":
      if (!p.kind || JSON.stringify(p).length > 8000000)
        throw new Error("Analysis too large.");
      s.analyses.push({ id: action.id, ...p });
      break;
    case "training":
      s.models = [...(s.models || []).filter((m) => m.id !== p.id), p];
      break;
    case "generation":
      s.designs = [...(s.designs || []), { id: action.id, ...p }];
      break;
    case "research":
      s.researchRuns = [...(s.researchRuns || []), { id: action.id, ...p }];
      break;
    case "restore":
      if (!p.state) throw new Error("Missing revision.");
      return structuredClone(p.state);
    default:
      throw new Error("Unknown action.");
  }
  return s;
}
export function replay(initial, events, index = events.length) {
  return events
    .slice(0, index)
    .reduce((s, e) => applyAction(s, e), structuredClone(initial));
}

/** Interpolate a recorded gesture without changing its final replay state. */
export function gestureView(samples, elapsed, initialView) {
  if (!samples?.length) return initialView;
  const target = samples[0].time + elapsed;
  let previous = { ...initialView, time: samples[0].time };
  for (const sample of samples) {
    if (sample.time >= target) {
      const fraction = sample.time === previous.time ? 1 :
        Math.max(0, Math.min(1, (target - previous.time) / (sample.time - previous.time)));
      return { ...initialView, ...previous,
        ...Object.fromEntries(["center", "span", "rotation"].map((key) =>
          [key, previous[key] + (sample[key] - previous[key]) * fraction])),
      };
    }
    previous = sample;
  }
  return { ...initialView, ...samples.at(-1) };
}
export function transformEdit(payload, events) {
  let p = { ...payload };
  for (const e of events) {
    if (["load", "restore"].includes(e.type))
      throw new Error("The region changed. Review and retry your edit.");
    if (e.type !== "edit") continue;
    const q = e.payload,
      delta = q.sequence.length - (q.end - q.start);
    if (q.end <= p.start) {
      p.start += delta;
      p.end += delta;
    } else if (q.start < p.end || (q.start === p.start && p.start === p.end))
      throw new Error(
        "Another collaborator edited this range. Review and retry.",
      );
  }
  return p;
}
