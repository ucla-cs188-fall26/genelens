// Presentation only: ordinals/labels never resolve or authorize a source.
export function sourceCommandOrdinals(keys,prefix='Source'){
 return new Map([...new Set(keys)].sort().map((key,index)=>[key,`${prefix} #${index+1}`]));
}
export function sourceCommandName(value){const text=String(value??'Source unavailable');return text.length>80?text.slice(0,80)+'…':text;}
export function sourceCommandPresentation({qualifier,sourceId,name,identity}){
 const fields=[{label:'Source ID',value:String(sourceId)},{label:'Source name',value:String(name??sourceId)}];
 function add(role){
  if(!Array.isArray(role))return;
  if(role[0]==='category+source'){fields.push({label:'Layer category',value:String(role[1])});add(role[2]);}
  else if(role[0]==='ucsc'){
   for(const [key,item]of Object.entries(role[1]))fields.push({label:key,value:item===null?'Unavailable':String(item)});
   fields.push({label:'Source version',value:role[2]===null?'Unavailable':String(role[2])});
  }
 }
 add(identity);fields.push({label:'Original source identity',value:JSON.stringify(identity)});
 return Object.freeze({qualifier,fields:Object.freeze(fields.map(Object.freeze))});
}
export function sourceGroupPresentation(group,qualifier){
 const fields=[{label:'Declared shared units',value:group.units},...group.tracks.map(track=>({label:`Source ${track.id}`,value:JSON.stringify(track.identity)}))];
 return Object.freeze({qualifier,fields:Object.freeze(fields.map(Object.freeze))});
}
