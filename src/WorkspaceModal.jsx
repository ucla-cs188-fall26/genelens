import React from "react";
import { X } from "lucide-react";
import WindowResize from './PersistedWindowResize.jsx';

export default function Modal({ title, onClose, children }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <h2>{title}</h2>
          <button aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
        <WindowResize label={title} minWidth={280} horizontalAnchor="center" verticalAnchor="center"/>
      </section>
    </div>
  );
}
