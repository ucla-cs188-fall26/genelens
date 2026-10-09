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
