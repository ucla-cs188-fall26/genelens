import {focusModalReturn} from '../shared/modal-return-focus.js';
const selector='button,input,textarea,select,summary,a[href],[tabindex],[contenteditable]:not([contenteditable="false"])';
const visible=node=>{
 if(!node?.isConnected||!node.getClientRects?.().length||node.closest?.('[inert],[hidden]'))return false;
 const style=node.ownerDocument?.defaultView?.getComputedStyle?.(node);
 return style?.visibility!=='hidden'&&style?.visibility!=='collapse';
};
export function createModalFocusOwner(doc,{schedule=callback=>requestAnimationFrame(callback),defer=schedule}={}){
 const layers=[];let generation=0,pendingReturn=null;
 const settleReturn=record=>{for(const finish of [...record?.waiters||[]])finish();};
 const focusable=node=>visible(node)&&!node.matches?.(':disabled')&&(node.tabIndex>=0||node.isContentEditable&&!node.hasAttribute('tabindex')&&!node.parentElement?.closest('[contenteditable]:not([contenteditable="false"])'));
 const returnable=node=>node!==doc.body&&visible(node)&&!node.matches?.(':disabled')&&(focusable(node)||node.hasAttribute?.('tabindex'))&&typeof node.focus==='function';
 const externalDialog=layer=>[...doc.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(node=>node!==layer.element&&!node.hasAttribute('data-workspace-modal')&&visible(node)&&!layer.element.contains(node));
 const top=layer=>layers.at(-1)===layer&&!externalDialog(layer);
 const items=layer=>[...layer.element.querySelectorAll(selector)].filter(focusable);
 const focusInside=layer=>{if(!top(layer))return;const target=focusable(layer.lastFocus)&&layer.element.contains(layer.lastFocus)?layer.lastFocus:focusable(layer.preferred)?layer.preferred:items(layer)[0]||layer.element;target.focus();};
 const fallback=()=>[...doc.querySelectorAll('[aria-label="Search genome"],.scene canvas,[data-modal-focus-fallback]')].find(focusable);
 return {
  waitForReturn(signal){
   const record=pendingReturn;if(!record||signal?.aborted)return null;
   return new Promise(resolve=>{
    const finish=()=>{record.waiters.delete(finish);signal?.removeEventListener('abort',finish);resolve();};
    record.waiters.add(finish);signal?.addEventListener('abort',finish,{once:true});
   });
  },
  // Read-only handoff for a nonmodal task opened from command search. The
  // palette's soon-to-be-disconnected input is not the task's native invoker.
  returnTarget(){return layers.at(-1)?.rootReturn||pendingReturn?.target||null;},
  acquire({element,preferred,opener,onClose}){
   const parent=layers.at(-1),rootReturn=parent?.rootReturn||pendingReturn?.target||(returnable(opener)?opener:null);
   const layer={element,preferred,rootReturn,returnTo:returnable(opener)&&!element.contains(opener)?opener:rootReturn,onClose,allowHandoff:false,lastFocus:null};
   generation++;settleReturn(pendingReturn);pendingReturn=null;layers.push(layer);
   const contain=event=>{if(!top(layer)||layer.allowHandoff)return;if(element.contains(event.target)){layer.lastFocus=event.target;return;}focusInside(layer);};
   doc.addEventListener('focusin',contain);
   // Preserve a child's deliberate autofocus rather than always stealing it.
   if(element.contains(doc.activeElement))layer.lastFocus=doc.activeElement;else focusInside(layer);
   return {
    keydown(event){
     if(!top(layer))return;
     event.stopPropagation();
     if(event.defaultPrevented||event.isComposing||event.nativeEvent?.isComposing||event.keyCode===229||event.nativeEvent?.keyCode===229)return;
     if(event.key==='Escape'){event.preventDefault();layer.onClose();return;}
     if(event.key==='Tab'){
      const list=items(layer),first=list[0],last=list.at(-1),active=doc.activeElement;
      if(!first){event.preventDefault();element.focus();}
      else if(!list.includes(active)||event.shiftKey&&active===first||!event.shiftKey&&active===last){event.preventDefault();(event.shiftKey?last:first).focus();}
     }
    },
    handoff(){layer.allowHandoff=true;defer(()=>{layer.allowHandoff=false;if(layers.includes(layer)&&top(layer)&&!element.contains(doc.activeElement))focusInside(layer);});},
    release(){
     const wasTop=layers.at(-1)===layer,index=layers.indexOf(layer);if(index<0)return;
     layers.splice(index,1);doc.removeEventListener('focusin',contain);
     if(!wasTop)return;
     const token=++generation,target=returnable(layer.returnTo)?layer.returnTo:layer.rootReturn;
     settleReturn(pendingReturn);
     const returning={target,token,waiters:new Set()};pendingReturn=returning;
     schedule(()=>{
      try{
      if(generation!==token)return;
      pendingReturn=null;
      const active=doc.activeElement;
      // An explicit child focus destination or a new modal owns focus now.
      if(active&&active!==doc.body&&visible(active)&&!active.matches?.(':disabled')&&!element.contains(active))return;
      const parent=layers.at(-1);if(parent){if(returnable(target)&&parent.element.contains(target))focusModalReturn(doc,target);else focusInside(parent);return;}
      const destination=returnable(target)?target:fallback();if(destination)focusModalReturn(doc,destination);
      }finally{settleReturn(returning);}
     });
    }
   };
  }
 };
}
const owners=new WeakMap();
export function modalFocusOwner(doc){let owner=owners.get(doc);if(!owner){owner=createModalFocusOwner(doc);owners.set(doc,owner);}return owner;}
export function waitForModalReturn(doc,signal){return doc&&typeof doc==='object'?modalFocusOwner(doc).waitForReturn(signal):null;}
