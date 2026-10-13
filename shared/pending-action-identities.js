// Completed local IDs remain protected while any queued action can still use
// them to prove that intervening history belongs to this local queue cohort.
// A size cap would invalidate that proof; idle completion is the safe boundary.
export function createPendingActionIdentities(){
 const ids=new Set();let pending=0;
 return {
  register(id){
   ids.add(id);pending++;let released=false;
   return ()=>{if(released)return;released=true;pending--;if(pending===0)ids.clear();};
  },
  has:id=>ids.has(id),
  get size(){return ids.size;},
  get pending(){return pending;},
 };
}
