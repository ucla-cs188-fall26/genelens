import React, { useState, useMemo } from "react";
import { BASE_COLORS, complement } from "../shared/model.js";
import { isSignalTrack, projectSignal, signalMaximum, normalizedSignal } from "./track-projection.js";
export const TRACK_COLORS = {
  genes: "#66dfb1",
  acetylation: "#d2a5fa",
  methylation: "#f3b776",
  conservation: "#71baf5",
  custom: "#b4bece",
};
function SequenceTracks({
  state,
  view,
  data,
  onSelect,
  onHover,
  onRange,
  peers,
}) {
  const min = view.center - view.span / 2,
    max = view.center + view.span / 2,
    [anchor, setAnchor] = useState(null),
    width = 1000,
    left = 144,
    right = 980,
    w = right - left,
    x = (p) => left + ((p - min) / view.span) * w;
  const maxima = useMemo(() => new Map((data?.tracks || []).map((track) =>
    [track.id, signalMaximum(track.features)])),[data?.tracks]);
  // Hover/selection/presence changes do not change genomic projections. Keep
  // those calculations out of the pointer-driven rendering path.
  const projectedTracks = useMemo(() => new Map((data?.tracks || []).map(t => {
    const signal = isSignalTrack(t);
    const visible = t.features.filter(feature => feature.end > min && feature.start < max);
    const projected = signal ? projectSignal(visible, min, max, 140) : visible;
    const overflow = !signal && projected.length > 300 ? projected.length - 300 : 0;
    return [t.id, { signal, visible, displayed: overflow ? projected.slice(0, 300) : projected, overflow }];
  })), [data?.tracks, min, max]);
  const rows = (data?.tracks || []).filter(
      (t) => state.overlays[t.kind] !== false && state.overlays[t.id] !== false,
    ),
    baseVisible = view.span <= 140,
    top = 62,
    rowHeight = 27,
    height = top + (rows.length + 2) * rowHeight;
  const point = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(
        state.sequence.length,
        Math.floor(
          min +
            ((((e.clientX - rect.left) / rect.width) * width - left) / w) *
              view.span -
            state.start,
        ),
      ),
    );
  };
  return (
    <div className="track-scroll">
      <svg
        className="sequence-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="DNA sequence and UCSC annotation tracks"
        onPointerDown={(e) => {
          if (e.target.dataset.base) {
            setAnchor(point(e));
            e.currentTarget.setPointerCapture(e.pointerId);
          }
        }}
        onPointerUp={(e) => {
          if (anchor !== null) {
            const end = point(e);
            onRange({
              start: Math.min(anchor, end),
              end: Math.min(state.sequence.length, Math.max(anchor, end) + 1),
            });
            setAnchor(null);
          }
        }}
      >
        <rect width={width} height={height} fill="#0d171d" rx="8" />
        {Array.from({ length: 7 }, (_, i) => {
          const p = min + (i * view.span) / 6;
          return (
            <g key={i}>
              <line
                x1={x(p)}
                x2={x(p)}
                y1="28"
                y2={height - 10}
                stroke="#1e2b34"
                strokeDasharray="3 5"
              />
              <text
                x={x(p)}
                y="19"
                textAnchor="middle"
                fill="#8596a6"
                fontSize="11"
              >
                {Math.max(1, Math.round(p) + 1).toLocaleString()}
              </text>
            </g>
          );
        })}
        <text x="14" y="45" className="svg-label">
          {baseVisible ? (data?.genome==="custom"||(data===state&&state.sequence!==state.reference)?"Working DNA":"Reference DNA") : "Sequence interval"}
        </text>
        {baseVisible ? (
          Array.from({ length: Math.ceil(view.span) }, (_, i) => {
            const p = Math.ceil(min) + i,
              b = data?.sequence?.[p - data.start] || "N";
            return (
              <text
                data-base="true"
                key={p}
                x={x(p + 0.5)}
                y="47"
                textAnchor="middle"
                fill={BASE_COLORS[b]}
                fontFamily="monospace"
                fontSize={view.span < 75 ? 13 : 10}
                onPointerOver={() =>
                  onHover({
                    name: `${b} · ${complement(b)}`,
                    kind: "Base pair",
                    start: p,
                    end: p + 1,
                  })
                }
                onPointerOut={() => onHover(null)}
                onClick={() =>
                  onSelect({ name: b, kind: "Base pair", start: p, end: p + 1 })
                }
              >
                {b}
              </text>
            );
          })
        ) : (
          <>
            <rect x={left} y="35" width={w} height="13" fill="#17352f" rx="3" />
            <text x={left + 10} y="45" fill="#83af9f" fontSize="10">
              Zoom to ≤140 bp to read individual bases
            </text>
          </>
        )}
        {rows.map((t, row) => {
          const { signal, visible, displayed, overflow } = projectedTracks.get(t.id);
          return (
          <g key={t.id}>
            <text x="14" y={top + row * rowHeight + 12} className="svg-label">
              {t.label || t.kind}
            </text>
            <line
              x1={left}
              x2={right}
              y1={top + row * rowHeight + 18}
              y2={top + row * rowHeight + 18}
              stroke="#22323c"
            />
            {displayed
              .map((f, i) => {
                const fx = x(Math.max(min, f.start)),
                  fw = Math.max(2, x(Math.min(max, f.end)) - fx),
                  value = signal ? normalizedSignal(f.value,t.kind==="conservation"?1:maxima.get(t.id)) : 1,
                  y = top + row * rowHeight;
                return (
                  <g
                    key={i}
                    className="track-feature"
                    data-kind={t.kind}
                    onPointerOver={() =>
                      onHover({ ...f, kind: t.kind, track: t.id })
                    }
                    onPointerOut={() => onHover(null)}
                    onClick={() =>
                      onSelect({ ...f, kind: t.kind, track: t.id, url: t.url })
                    }
                  >
                    <rect
                      x={fx}
                      y={y + (t.kind === "genes" ? 4 : 16 - value * 14)}
                      width={fw}
                      height={t.kind === "genes" ? 10 : value * 14}
                      rx="2"
                      fill={TRACK_COLORS[t.kind] || TRACK_COLORS.custom}
                      opacity=".85"
                    />
                    {t.kind === "genes" && fw > 65 && (
                      <text x={fx + 5} y={y + 13} fill="#092118" fontSize="10">
                        {f.name}
                      </text>
                    )}
                  </g>
                );
              })}
            {overflow>0&&<text x={right} y={top+row*rowHeight+12} textAnchor="end" fill="#f3b776" fontSize="10"
              stroke="#0d171d" strokeWidth="3" paintOrder="stroke"
              role="button" tabIndex="0" aria-label={`Inspect ${overflow} additional ${t.kind} features`}
              onKeyDown={(event)=>{if(["Enter"," "].includes(event.key)){event.preventDefault();event.currentTarget.dispatchEvent(new MouseEvent("click",{bubbles:true}));}}}
              onClick={()=>onSelect({kind:"Track overflow",name:`${overflow} additional ${t.label||t.kind} features`,start:min,end:max,
                details:{visibleFeatureCount:visible.length,displayedFeatureCount:300,additionalFeatures:visible.slice(300)}})}>
              Showing 300 / {visible.length} · click for additional features
            </text>}
            {!t.features.length && (
              <text
                x={left + 10}
                y={top + row * rowHeight + 12}
                fill="#60727f"
                fontSize="10"
              >
                No features in this interval
              </text>
            )}
          </g>
        );})}
        <text
          x="14"
          y={top + rows.length * rowHeight + 12}
          className="svg-label"
        >
          Your annotations
        </text>
        {state.annotations
          .filter(
            (a) => a.end + state.start > min && a.start + state.start < max,
          )
          .map((a) => (
            <g
              key={a.id}
              onClick={() =>
                onSelect({
                  ...a,
                  name: a.label,
                  kind: "Annotation",
                  start: a.start + state.start,
                  end: a.end + state.start,
                })
              }
            >
              <rect
                x={Math.max(left, x(a.start + state.start))}
                y={top + rows.length * rowHeight + 2}
                width={Math.max(
                  2,
                  Math.min(right, x(a.end + state.start)) -
                    Math.max(left, x(a.start + state.start)),
                )}
                height="15"
                fill={a.color}
                rx="3"
              />
              <text
                x={Math.max(left, x(a.start + state.start)) + 4}
                y={top + rows.length * rowHeight + 13}
                fill="#091414"
                fontSize="10"
              >
                {a.label}
              </text>
            </g>
          ))}
        {peers
          .filter(
            (p) =>
              p.cursor !== null &&
              p.cursor + state.start >= min &&
              p.cursor + state.start <= max,
          )
          .map((p) => (
            <g key={p.connectionId}>
              <line
                x1={x(p.cursor + state.start)}
                x2={x(p.cursor + state.start)}
                y1="27"
                y2={height - 12}
                stroke={p.user.color}
                strokeWidth="2"
              />
              <text
                x={x(p.cursor + state.start) + 4}
                y={height - 7}
                fill={p.user.color}
                fontSize="10"
              >
                {p.user.name}
              </text>
            </g>
          ))}
      </svg>
      <span className="track-hint">
        Drag across base labels to select a range · UCSC coordinates are 1-based
        in the ruler
      </span>
    </div>
  );
}
export default React.memo(SequenceTracks);
