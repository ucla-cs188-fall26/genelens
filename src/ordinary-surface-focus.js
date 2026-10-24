import {modalFocusOwner} from './modal-focus-owner.js';

/** One-shot native focus return; never focuses while opening a task. */
export function createOrdinarySurfaceFocus({document:doc,isCurrent,mayRestore=()=>true,readRoot,readSurface,schedule=callback=>requestAnimationFrame(callback),cancel=id=>cancelAnimationFrame(id)}){
 let active=true,version=0,pending=null;const invokers=new Map();
 const current=()=>active&&isCurrent()===true;
 const visible=node=>{
  const root=readRoot();if(!node||!root||root.isConnected===false||node.isConnected===false||!root.contains(node)||node.disabled||node.closest?.('[hidden],[inert]')||!node.getClientRects?.().length||typeof node.focus!=='function')return false;
  const style=doc?.defaultView?.getComputedStyle?.(node);return style?.visibility!=='hidden'&&style?.visibility!=='collapse';
 };
 const invalidate=()=>{version++;if(pending){cancel(pending.frame);pending=null;}};
 const focusChanged=()=>invalidate();doc?.addEventListener?.('focusin',focusChanged);
 return {
  capture(id,explicitInvoker){
   if(!doc||!readRoot()||!current())return;invalidate();const literal=arguments.length>1;let node=literal?explicitInvoker:doc.activeElement;
   if(literal)invokers.delete(id);
   if(!literal&&node?.closest?.('[role="dialog"][aria-modal="true"]'))node=modalFocusOwner(doc).returnTarget();
   if(!readSurface(id)?.contains?.(node)&&visible(node))invokers.set(id,node);
  },
  restore(id){
   if(!doc||!readRoot()||!current()||!mayRestore())return;invalidate();const from=doc.activeElement,surface=readSurface(id);
   // Escape from an unrelated visible control must not steal its focus.
   if(from&&from!==doc?.body&&!surface?.contains?.(from))return;
   const stamp=version,request={frame:null};pending=request;request.frame=schedule(()=>{
    if(pending!==request||version!==stamp||!current()||!mayRestore())return;pending=null;
    if(doc?.activeElement!==from&&doc?.activeElement!==doc?.body)return;
    const root=readRoot(),target=invokers.get(id),fallback=()=>[...(root?.querySelectorAll?.('[aria-label="Anchored feature details"] button,[aria-label="Workspace menu"],.studio-menubar summary,[data-modal-focus-fallback]')||[])].find(visible);
    (visible(target)?target:fallback())?.focus({preventScroll:true});
   });
  },
  dispose(){if(!active)return;invalidate();active=false;invokers.clear();doc?.removeEventListener?.('focusin',focusChanged);}
 };
}
