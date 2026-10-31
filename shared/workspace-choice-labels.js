// Presentation only: original full IDs remain option values and dispatch scope.
// Unique names stay untouched. Same-name rows expose an ID prefix long enough
// to distinguish every DISTINCT ID in that actual collection, independent of order.
export function workspaceChoiceLabels(workspaces){
 const visibleName=value=>String(value??'').replace(/[\t\n\f\r ]+/g,' ').trim();
 const groups=new Map();for(const row of workspaces){const name=visibleName(row.name);if(!groups.has(name))groups.set(name,[]);groups.get(name).push(String(row.id));}
 return workspaces.map(row=>{const name=String(row.name??''),ids=groups.get(visibleName(row.name));if(ids.length<2)return row.name;const id=String(row.id),others=ids.filter(value=>value!==id);let width=Math.min(8,id.length);while(width<id.length&&others.some(other=>other.slice(0,width)===id.slice(0,width)))width++;return name+' \u00b7 '+id.slice(0,width);});
}
