/** Ephemeral capabilities exist only on mounted automatic projections, not IDs. */
export const AUTOMATIC_PRESENTATION_GATE=Symbol('mounted automatic presentation gate');
export function automaticGateCurrent(gate){if(!gate)return true;try{return gate.isCurrent()===true;}catch{return false;}}
export function bindAutomaticSceneGate(gate,{object,elements=[],invalidate=()=>{},onInvalidated=()=>{}}={}){
  if(!gate)return()=>{};
  let disposed=false;
  const initialVisible=object?.visible,dom=elements.filter(Boolean).map(element=>({element,hidden:element.hidden,aria:element.getAttribute('aria-hidden'),display:element.style.display,disabled:element.disabled}));
  const apply=()=>{
    if(disposed)return;
    const current=automaticGateCurrent(gate);
    if(object)object.visible=current;
    for(const {element,display} of dom){element.hidden=!current;element.style.display=current?display:'none';element.setAttribute('aria-hidden',String(!current));if(element.tagName==='OPTION')element.disabled=!current;}
    if(!current)onInvalidated();
    invalidate();
  };
  apply();const unsubscribe=gate.subscribe(apply);apply();
  return()=>{if(disposed)return;disposed=true;unsubscribe();if(object)object.visible=initialVisible;for(const {element,hidden,aria,display,disabled} of dom){element.hidden=hidden;element.style.display=display;if(aria===null)element.removeAttribute('aria-hidden');else element.setAttribute('aria-hidden',aria);if(element.tagName==='OPTION')element.disabled=disabled;}};
}
export function guardAutomaticRaycast(gate,raycast){return function(raycaster,hits){if(this.visible&&automaticGateCurrent(gate))raycast.call(this,raycaster,hits);};}
