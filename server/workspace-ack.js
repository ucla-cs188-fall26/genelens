/** Detached conservative own-head DTO, captured before its save barrier. */
export function captureWorkspaceAck(workspace,data){return structuredClone(data(workspace));}
/** Compact paths deliberately do not clone the complete scientific workspace. */
export function captureEventAck(workspace,event,compact,data){
 const captured=structuredClone(event);
 return compact?{event:captured,revision:captured.revision}:{event:captured,workspace:captureWorkspaceAck(workspace,data)};
}
