// Lifetime tokens only: the dialog value remains in its one React state owner.
export const modalOwnerKey=(userId,workspaceId)=>JSON.stringify([userId??null,workspaceId??null]);
export function createModalSession(owner){
 let current={owner};
 return {
  observeOwner(next){if(next!==current.owner)current={owner:next};},
  intent(){current={owner:current.owner};},
  capture(){return current;},
  isCurrent(token){return token===current;},
 };
}
