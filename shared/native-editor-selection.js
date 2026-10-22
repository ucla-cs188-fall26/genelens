const fields=['lifetime','windowStart','strand','sequence','revision','sourceVersion','visible'];
export const sameNativeSelectionContext=(a,b)=>!!a&&!!b&&fields.every(key=>Object.is(a[key],b[key]));
export function ownedSelectionReceipt(node,context){return {node,context,start:node.selectionStart,end:node.selectionEnd};}
/** Read current DOM offsets only after committed source/value validation. */
export function nativeSelectionAllowed(node,committed,receipt){
 if(!node||node!==committed?.node||!node.isConnected||node.ownerDocument?.activeElement!==node||node.value!==committed.context.visible||committed.isCurrent?.()===false)return false;
 if(receipt){
  if(receipt.node!==node||!sameNativeSelectionContext(receipt.context,committed.context))return false;
  if(receipt.start===node.selectionStart&&receipt.end===node.selectionEnd)return false;
 }
 return true;
}
export function attachNativeEditorSelection(node,read,receipt){
 const listener=event=>{const committed=read();if(event.target!==node||!nativeSelectionAllowed(node,committed,receipt.current))return;if(committed.select()===true)receipt.current=null;};
 node.addEventListener('select',listener);return()=>node.removeEventListener('select',listener);
}

/** React's synthetic beforeInput omits native deletion events on some hosts.
 * Capture on the actual committed textarea without owning/cancelling input. */
export function attachNativeEditorInput(node,read){
 const listener=event=>{
  const committed=read();
  if(event.target!==node||event.isComposing||typeof event.inputType!=='string'||!event.inputType||!nativeSelectionAllowed(node,committed,null))return;
  committed.captureInput?.({value:node.value,start:node.selectionStart,end:node.selectionEnd,type:event.inputType});
 };
 node.addEventListener('beforeinput',listener);
 return()=>node.removeEventListener('beforeinput',listener);
}
