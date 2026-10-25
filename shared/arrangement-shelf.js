/** Stable presentation identities, independent of the user's current order. */
export const arrangementShelf=Object.freeze([
 ['orbit','Orbit molecule'],['select','Select DNA in 3D'],['pin','Pin between bases'],['highlight','Highlight interval'],['text','Anchored text'],['draw','Free-form annotation'],['dock','Toggle sequence dock'],['collection','Workspace controls'],['properties','Toggle properties'],['history','Open history timeline'],['frame','Frame opened DNA']
].map(([id,label])=>Object.freeze({id,label})));
export function defaultShelfPins(layout){return layout==='studio'?['orbit','select','dock','frame']:[];}
export function normalizeShelfPins(value){
 if(!Array.isArray(value))return [];
 // Membership is bounded by the finite inventory; order belongs to shelfOrder.
 const chosen=new Set(value.slice(0,100).filter(id=>typeof id==='string'));
 return arrangementShelf.filter(row=>chosen.has(row.id)).map(row=>row.id);
}
export const shelfSettingId=(label,direction)=>{const item=arrangementShelf.find(row=>row.label===label);return item&&['earlier','later','pinned'].includes(direction)?`settings.layout.shelf.${item.id}.${direction}`:null;};
