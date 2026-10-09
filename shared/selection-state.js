/** Reuse only exactly equivalent plain selection state, never hidden metadata. */
export function retainExactSelectionState(previous, next) {
  if(previous===next)return previous;
  if(!previous||!next||typeof previous!=='object'||typeof next!=='object')return next;
  const priorKeys=Reflect.ownKeys(previous),nextKeys=Reflect.ownKeys(next);
  return priorKeys.length===nextKeys.length&&nextKeys.every(key=>Object.prototype.hasOwnProperty.call(previous,key)&&Object.is(previous[key],next[key]))?previous:next;
}
