import React from 'react';
import {ChevronRight,Settings2,X,Check} from 'lucide-react';

export default function WorkspaceHeaderNotices({organisms,assembly,chrom,workspaceName,onRename,renameCommand,replaying,center,span,source,openSpan,revision,error,notice,unresolvedResume,onDismissError,onDismissNotice,onDismissResume,compact=false}) {
  const renameReasonId=React.useId();
  return <>
          {!compact&&<div className="workspace-top viewport-title">
            <div>
              <div className="breadcrumb">
                {organisms.find((o) => o.id === assembly)?.name ||
                  "Custom DNA"}{" "}
                <ChevronRight size={12} /> {assembly}{" "}
                <ChevronRight size={12} /> {chrom}
              </div>
              <div className="workspace-title">
                <h1>{workspaceName}</h1>
                <button
                  title="Rename workspace"
                  aria-disabled={renameCommand?.enabled===false||undefined}
                  aria-describedby={renameCommand?.enabled===false?renameReasonId:undefined}
                  onClick={onRename}
                >
                  <Settings2 size={15} />
                </button>
                {renameCommand?.enabled===false&&<small id={renameReasonId}>{renameCommand.disabledReason}</small>}
                <span className="chip mint">
                  {replaying ? "REPLAY" : "LIVE WORKSPACE"}
                </span>
              </div>
            </div>
            <div className="region-summary">
              <strong>
                {chrom}:
                {Math.max(
                  1,
                  Math.round(center - span / 2) + 1,
                ).toLocaleString()}
                –
                {Math.round(
                  center + span / 2,
                ).toLocaleString()}
              </strong>
              <span>
                {source} · {openSpan} open ·
                revision {revision}
              </span>
            </div>
          </div>}
          {error && (
            <div className="toast error" role="alert">
              <X size={15} />
              {error}
              <button aria-label="Dismiss error" onClick={onDismissError}>
                <X size={14} />
              </button>
            </div>
          )}
          {notice && (
            <div className="toast notice" role="status">
              <Check size={15} />
              {notice}
              <button aria-label="Dismiss notice" onClick={onDismissNotice}>
                <X size={14} />
              </button>
            </div>
          )}
          {unresolvedResume && (
            <div className="toast notice resume-notice" role="status" aria-label="Unresolved previous target">
              <details><summary>Previous target unresolved: {unresolvedResume.reason}</summary>
                <p>Prior context is retained below. No old coordinates were applied. Draft recovery is separate.</p>
                <pre style={{maxHeight:200,overflow:'auto',whiteSpace:'pre-wrap'}}>{JSON.stringify(unresolvedResume.priorContext,null,2)}</pre>
              </details>
              <button aria-label="Dismiss unresolved previous target" onClick={onDismissResume}><X size={14}/></button>
            </div>
          )}
  </>;
}
