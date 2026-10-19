import React,{useRef,useLayoutEffect} from "react";
import { X } from "lucide-react";
import WindowResize from './PersistedWindowResize.jsx';
import {useModalFocus} from './use-modal-focus.js';
import {createModalBackdropIntent} from './modal-backdrop-intent.js';

export default function Modal({ title, onClose, children }) {
  const dialog=useRef(null),close=useRef(null),focus=useModalFocus(dialog,close,onClose);
  const latestClose=useRef(onClose),backdrop=useRef(null);
  useLayoutEffect(()=>{latestClose.current=onClose;},[onClose]);
  if(!backdrop.current)backdrop.current=createModalBackdropIntent(()=>latestClose.current());
  return (
    <div className="modal-backdrop" {...focus} {...backdrop.current}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-workspace-modal="true"
        ref={dialog}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-header">
          <h2>{title}</h2>
          <button ref={close} aria-label="Close dialog" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
        <WindowResize label={title} minWidth={280} horizontalAnchor="center" verticalAnchor="center"/>
      </section>
    </div>
  );
}
