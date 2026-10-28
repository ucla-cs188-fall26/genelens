// Presentation-only HTML drag lineage; a transferable string cannot mint it.
const readers=new WeakMap();let active=null,serial=0;
export function observePinToolDrag(owner,capture){if(!owner||typeof owner!=='object')return()=>{};readers.set(owner,capture);return()=>{if(readers.get(owner)===capture)readers.delete(owner);if(active?.capture===capture)active=null;};}
export function beginPinToolDrag(owner,transfer){active=null;const capture=owner&&readers.get(owner);if(!capture||!transfer?.setData)return false;const origin=capture();if(!origin)return false;const token='pin:'+ ++serial;active={owner,capture,origin,token};transfer.setData('application/x-biolens-tool',token);return true;}
export function readPinToolDrag(owner,capture,transfer){if(!active||active.owner!==owner||active.capture!==capture||readers.get(owner)!==capture)return null;if(transfer&&transfer.getData?.('application/x-biolens-tool')!==active.token)return null;return active.origin;}
export function endPinToolDrag(){active=null;}
