import React from 'react';
import {X,Download,Save,Plus,Scissors,Tag} from 'lucide-react';
import WindowResize from './PersistedWindowResize.jsx';
import {BASE_COLORS} from '../shared/model.js';
import EditFeedback from './EditFeedback.js';
import {useAdvancedEditReview} from './use-advanced-edit-review.js';
import AdvancedEditComparison from './AdvancedEditComparison.jsx';

export default function AdvancedRangeEditor({layout,shownPanel,sequence,start,range,replacementDNA,strand='+',annotationLabel,color,annotations,mutationDisabled,mutationUnavailableReason,onClose,onExport,onSelectRange,onApplyEdit,onPrepareEdit,onConfirmEdit,reviewScope,onAnnotate,onRemoveAnnotation,onStartChange,onEndChange,onReplacementChange,onAnnotationChange,onColorChange,editFeedback,onDismissEditFeedback}) {
  const review=useAdvancedEditReview({sequence,start,range,replacementDNA,strand,mutationDisabled,onApplyEdit,onPrepareEdit,onConfirmEdit,reviewScope});
  return (
                  <section ref={review.editorRootRef} className="editor-panel">
                    <WindowResize label="sequence editor" minWidth={320} anchoredBottom resetKey={layout}/>
                    <div className="panel-header">
                      <div>
                        <span className="eyebrow">
                          {shownPanel === "edit"
                            ? "EDIT THE GENOME"
                            : "YOUR WORKING SEQUENCE"}
                        </span>
                        <h2>
                          {shownPanel === "edit"
                            ? "Sequence editor"
                            : "Sequence & annotations"}
                        </h2>
                      </div>
                      <button aria-label="Close advanced editor" onClick={()=>review.close(onClose)}><X size={14} /></button>
                      <button
                        aria-label="Export displayed sequence FASTA"
                        title="Export the recorded sequence displayed in this editor, not an unsaved draft."
                        disabled={!sequence.length}
                        onClick={onExport}
                      >
                        <Download size={14} />
                        FASTA
                      </button>
                    </div>
                    <EditFeedback descriptor={editFeedback} onDismiss={onDismissEditFeedback}/>
                    <div className="sequence-preview">
                      {sequence
                        .slice(
                          Math.max(0, range.start - 20),
                          Math.min(sequence.length, range.end + 60),
                        )
                        .split("")
                        .map((b, i) => {
                          const index = Math.max(0, range.start - 20) + i;
                          return (
                            <button
                              title={"Position " + (start + index + 1)}
                              key={index}
                              style={{ color: BASE_COLORS[b] }}
                              className={
                                index >= range.start && index < range.end
                                  ? "selected"
                                  : ""
                              }
                              onClick={()=>onSelectRange({start:index,end:index+1})}
                            >
                              {b}
                            </button>
                          );
                        })}
                      {!sequence && (
                        <p>
                          Open a UCSC region or create your own sequence to
                          start editing.
                        </p>
                      )}
                    </div>
                    <div className="editor-grid">
                      <div>
                        <div className="range-fields">
                          <label>
                            Start (local, 0-based)
                            <input
                              aria-label="Edit start"
                              type="number"
                              min="0"
                              max={sequence.length}
                              readOnly={!review.fieldsReady}
                              value={range.start}
                              onChange={event=>review.change('start',event,onStartChange)}
                            />
                          </label>
                          <label>
                            End (exclusive)
                            <input
                              aria-label="Edit end"
                              type="number"
                              min="0"
                              max={sequence.length}
                              readOnly={!review.fieldsReady}
                              value={range.end}
                              onChange={event=>review.change('end',event,onEndChange)}
                            />
                          </label>
                        </div>
                        <label className="field-label">
                          Replacement / inserted sequence
                        </label>
                        <textarea
                          aria-label="Replacement DNA"
                          className="dna-input"
                          readOnly={!review.fieldsReady}
                          placeholder="ACGT… (empty replacement deletes selection)"
                          value={replacementDNA}
                          onChange={event=>review.change('replacement',event,onReplacementChange)}
                        />
                        <div className="inline-actions">
                          <button
                            className="primary"
                            onClick={event=>review.request("replace",event?.currentTarget)}
                            disabled={mutationDisabled||!review.ready}
                          >
                            <Save size={14} />
                            Replace
                          </button>
                          <button
                            onClick={event=>review.request("insert",event?.currentTarget)}
                            disabled={mutationDisabled||!review.ready}
                          >
                            <Plus size={14} />
                            Insert
                          </button>
                          <button
                            onClick={event=>review.request("delete",event?.currentTarget)}
                            disabled={mutationDisabled||!review.ready}
                          >
                            <Scissors size={14} />
                            Delete
                          </button>
                        </div>
                        {review.unavailable&&<p>{mutationUnavailableReason||review.unavailable}</p>}
                        {review.review?<AdvancedEditComparison comparisonRef={review.comparisonRef} headingRef={review.headingRef} review={review.review} onConfirm={review.confirm} onCancel={review.cancel} readPreview={review.readPreview} message={review.message}/>:review.message&&<p role="status">{review.message}</p>}
                        <small>
                          Edits apply to the open sequence and are saved with
                          your identity and timestamp.
                        </small>
                      </div>
                      <div className="annotation-form">
                        <label className="field-label">
                          Annotate selected range
                        </label>
                        <input
                          aria-label="Annotation label"
                          placeholder="e.g. Promoter candidate"
                          value={annotationLabel}
                          onChange={onAnnotationChange}
                        />
                        <div className="inline-actions">
                          <input
                            aria-label="Annotation color"
                            type="color"
                            value={color}
                            onChange={onColorChange}
                          />
                          <button
                            onClick={onAnnotate}
                            disabled={!annotationLabel || mutationDisabled}
                          >
                            <Tag size={14} />
                            Add annotation
                          </button>
                        </div>
                        <div className="annotation-list">
                          {annotations.map((a) => (
                            <div key={a.id}>
                              <span
                                className="layer-color"
                                style={{ background: a.color }}
                              />
                              <button
                                onClick={()=>onSelectRange({start:a.start,end:a.end})}
                              >
                                {a.label}{" "}
                                <small>
                                  {a.start}–{a.end}
                                </small>
                              </button>
                              <button
                                title="Remove annotation"
                                disabled={mutationDisabled}
                                onClick={()=>onRemoveAnnotation(a.id)}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          ))}
                          {!annotations.length && (
                            <p>
                              Your annotations appear in both the 2D and 3D
                              views.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
  );
}
