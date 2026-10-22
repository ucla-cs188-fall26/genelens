/** Reuse only exactly equivalent plain selection state, never hidden metadata. */
export function retainExactSelectionState(previous, next) {
  if(previous===next)return previous;
  if(!previous||!next||typeof previous!=='object'||typeof next!=='object')return next;
  const priorKeys=Reflect.ownKeys(previous),nextKeys=Reflect.ownKeys(next);
  return priorKeys.length===nextKeys.length&&nextKeys.every(key=>Object.prototype.hasOwnProperty.call(previous,key)&&Object.is(previous[key],next[key]))?previous:next;
}

/** Native caret/range changes are local and need not create document events. */
export function localSelectionZoomAnchor(state,range,selected,view) {
  if(state.browsingReference||!selected||!range)return undefined;
  if(!Number.isInteger(range.start)||!Number.isInteger(range.end)||range.start<0||range.end<range.start||range.end>(state.sequence?.length||0))return undefined;
  if(selected.genome&&selected.genome!==state.genome||selected.chrom&&selected.chrom!==state.chrom)return undefined;
  if(selected.anchor?.assembly&&selected.anchor.assembly!==state.genome||selected.anchor?.contig&&selected.anchor.contig!==state.chrom)return undefined;
  if(selected.start!==state.start+range.start||selected.end!==state.start+range.end)return undefined;
  if(view){
    if(!Number.isFinite(view.center)||!Number.isFinite(view.span)||view.span<=0)return undefined;
    const left=view.center-view.span/2,right=view.center+view.span/2;
    if(selected.start===selected.end?selected.start<left||selected.start>right:selected.end<=left||selected.start>=right)return undefined;
  }
  return state.start+(range.start+range.end)/2;
}
