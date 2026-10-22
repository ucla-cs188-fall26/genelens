// Synchronous provenance for focusin caused by the existing modal return owner.
// No DOM-event property, timeout exemption, or transferable authority is used.
const returning=new WeakMap();
export function focusModalReturn(document,target){
 const previous=returning.get(document);returning.set(document,target);
 try{target.focus();}finally{if(previous)returning.set(document,previous);else returning.delete(document);}
}
export function isModalReturnFocus(document,event){return event.type==='focusin'&&returning.get(document)===event.target;}
