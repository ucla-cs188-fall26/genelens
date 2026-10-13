// Recheck a captured owner's permission before dispatch, without interpreting a
// switch to another workspace as revocation of the originating owner's work.
export function captureToolMutationPermission(current,owner){
 const initiallyAllowed=current.current.owner===owner&&current.current.allowed;
 return ()=>initiallyAllowed&&(current.current.owner!==owner||current.current.allowed);
}
