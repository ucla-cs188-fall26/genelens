import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

/** Bounded native text editing; queued edits remain optimistic while saving. */
export default function InlineSequenceEditor({ state, range, onRange, onEdit, onAnnotate, readOnly = false, onError }) {
  const [sequence, setSequence] = useState(state.sequence || "");
  const [windowStart, setWindowStart] = useState(Math.max(0, (range?.start || 0) - 60));
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(0);
  const input = useRef(null), shadow = useRef(sequence), authoritative = useRef(state.sequence || "");
  const queue = useRef(Promise.resolve()), pending = useRef(0), epoch = useRef(0);
  const caret = useRef(null), before = useRef(null), focused = useRef(false);
  const identity = `${state.genome}:${state.chrom}:${state.start}`;
  const lastIdentity = useRef(identity);
  authoritative.current = state.sequence || "";
  const visible = sequence.slice(windowStart, windowStart + 200);
  const report = error => onError?.(error?.message || String(error));
  useEffect(() => () => { epoch.current++; }, []);

  useEffect(() => {
    if (lastIdentity.current !== identity) {
      epoch.current++;
      pending.current = 0;
      setSaving(0);
      lastIdentity.current = identity;
    }
    if (!pending.current) {
      shadow.current = state.sequence || "";
      setSequence(shadow.current);
    }
  }, [state.sequence, identity]);

  useLayoutEffect(() => {
    const start = Math.max(0, Math.min(sequence.length, range?.start || 0));
    const end = Math.max(start, Math.min(sequence.length, range?.end ?? start));
    if (start < windowStart || start > windowStart + 199 || (!focused.current && end > windowStart + 200)) {
      setWindowStart(Math.max(0, start - 60));
    }
    if (!focused.current) caret.current = { start, end };
  }, [range?.start, range?.end, sequence.length, windowStart]);

  useLayoutEffect(() => {
    if (!input.current || !caret.current) return;
    const { start, end } = caret.current;
    input.current.setSelectionRange(Math.max(0, start - windowStart), Math.max(0, end - windowStart));
    caret.current = null;
  });

  function select() {
    if (!input.current || !focused.current) return;
    // A native user selection wins over any pending external caret update.
    caret.current = null;
    onRange?.({ start: windowStart + input.current.selectionStart, end: windowStart + input.current.selectionEnd });
  }

  function edit(event) {
    const next = event.target.value.toUpperCase();
    if (/[^ACGTN]/.test(next)) {
      report(new Error("Type only A, C, G, T or N."));
      const selection = before.current || { start: event.target.selectionStart, end: event.target.selectionStart };
      event.target.value = visible;
      event.target.setSelectionRange(selection.start, selection.end);
      before.current = null;
      return;
    }
    let start = 0, end = visible.length, inserted;
    const captured = before.current;
    before.current = null;
    if (captured && captured.value === visible) {
      start = captured.start;
      end = captured.end;
      if (captured.type === "deleteContentBackward" && start === end) start = Math.max(0, start - 1);
      if (captured.type === "deleteContentForward" && start === end) end = Math.min(visible.length, end + 1);
      const count = next.length - (visible.length - (end - start));
      if (count >= 0 && next.slice(0, start) === visible.slice(0, start) && next.slice(start + count) === visible.slice(end)) {
        inserted = next.slice(start, start + count);
      }
    }
    if (inserted === undefined) {
      // Paste, browser undo and composition also use a validated minimal splice.
      start = 0;
      while (start < visible.length && start < next.length && visible[start] === next[start]) start++;
      let suffix = 0;
      while (suffix < visible.length - start && suffix < next.length - start && visible.at(-1 - suffix) === next.at(-1 - suffix)) suffix++;
      end = visible.length - suffix;
      inserted = next.slice(start, next.length - suffix);
    }
    const payload = { start: windowStart + start, end: windowStart + end, sequence: inserted };
    if (payload.start === payload.end && !inserted) return;
    const position = windowStart + event.target.selectionStart;
    commit(payload, position);
  }

  function commit(payload, position) {
    const expectedSequence = shadow.current;
    const nextFull = shadow.current.slice(0, payload.start) + payload.sequence + shadow.current.slice(payload.end);
    if (nextFull.length > 100000) {
      report(new Error("Sequence limit is 100,000 bases."));
      return;
    }
    shadow.current = nextFull;
    setSequence(nextFull);
    caret.current = { start: position, end: position };
    onRange?.(caret.current);
    pending.current++;
    setSaving(pending.current);
    const generation = epoch.current;
    queue.current = queue.current.catch(() => {}).then(async () => {
      if (generation !== epoch.current) return;
      try {
        await onEdit(payload, { expectedSequence });
        if (generation === epoch.current) {
          pending.current--;
          setSaving(pending.current);
        }
      } catch (error) {
        if (generation !== epoch.current) return;
        epoch.current++;
        pending.current = 0;
        setSaving(0);
        shadow.current = authoritative.current;
        setSequence(shadow.current);
        report(error);
      }
    });
  }

  async function annotate() {
    if (!label.trim() || !range || range.end <= range.start || saving || readOnly) return;
    try {
      await onAnnotate({ start: range.start, end: range.end, label: label.trim(), color: "#66dfb1" });
      setLabel("");
    } catch (error) { report(error); }
  }

  return <section className="inline-sequence-editor" aria-label="Direct DNA editing">
    <div className="inline-editor-heading">
      <label htmlFor="inline-dna-sequence">Type bases directly · drag to highlight</label>
      <small>{(state.start + windowStart + 1).toLocaleString()}–{(state.start + windowStart + visible.length).toLocaleString()} · {saving ? "Saving edits…" : readOnly ? "Read-only playback" : "Working DNA"}</small>
    </div>
    <textarea id="inline-dna-sequence" ref={input} value={visible} readOnly={readOnly}
      rows={2} spellCheck={false} autoCapitalize="characters" autoCorrect="off" aria-label="Edit DNA bases directly"
      placeholder="Type A, C, G, T or N to create DNA"
      onFocus={() => { focused.current = true; caret.current = null; }} onBlur={() => { focused.current = false; }}
      onBeforeInput={event => { before.current = { value: visible, start: event.target.selectionStart, end: event.target.selectionEnd, type: event.nativeEvent.inputType || before.current?.type }; }}
      onKeyDown={event => {
        // React's synthetic beforeInput does not expose inputType consistently
        // across browsers. Preserve the actual insertion/deletion coordinate,
        // especially in repeated-base runs where string diffs are ambiguous.
        if (!event.ctrlKey && !event.metaKey && event.key.length === 1 && !/^[ACGTN]$/i.test(event.key)) {
          event.preventDefault();
          report(new Error("Type only A, C, G, T or N."));
          return;
        }
        if (!readOnly && event.target.selectionStart === event.target.selectionEnd) {
          const cursor = windowStart + event.target.selectionStart;
          if (event.key === "Backspace" && event.target.selectionStart === 0 && cursor > 0) {
            event.preventDefault();
            setWindowStart(Math.max(0, windowStart - 60));
            commit({ start: cursor - 1, end: cursor, sequence: "" }, cursor - 1);
            return;
          }
          if (event.key === "Delete" && event.target.selectionStart === visible.length && cursor < shadow.current.length) {
            event.preventDefault();
            commit({ start: cursor, end: cursor + 1, sequence: "" }, cursor);
            return;
          }
        }
        if (!event.ctrlKey && !event.metaKey && (event.key.length === 1 || ["Backspace", "Delete"].includes(event.key))) {
          before.current = { value: visible, start: event.target.selectionStart, end: event.target.selectionEnd,
            type: event.key === "Backspace" ? "deleteContentBackward" : event.key === "Delete" ? "deleteContentForward" : "insertText" };
        }
      }}
      onChange={edit} onSelect={select} onMouseUp={select} onKeyUp={select} />
    <div className="inline-annotation-controls">
      <input aria-label="Name highlighted DNA annotation" placeholder="Name highlighted sequence" value={label}
        maxLength={200} disabled={readOnly} onChange={event => setLabel(event.target.value)}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); annotate(); } }} />
      <button type="button" disabled={readOnly || saving > 0 || !label.trim() || !range || range.end <= range.start} onClick={annotate}>Annotate highlight</button>
      <small>{range?.end > range?.start ? `${range.end - range.start} bases highlighted` : "Drag across bases to select"}</small>
    </div>
  </section>;
}
