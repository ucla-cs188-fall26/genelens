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
   const names={assembly:'Assembly',source:'Source',hubUrl:'Hub URL',catalogId:'Catalog ID',sourceTrack:'Source track',sample:'Sample',snapshotId:'Snapshot ID'};
   for(const [key,item]of Object.entries(role[1]))fields.push({label:names[key]||key,value:item===null?'Unavailable':String(item)});
   fields.push({label:'Source version',value:role[2]===null?'Unavailable':String(role[2])});
  }
  else if(role[0]==='legacy')for(const [index,label]of [[2,'Source'],[3,'Assembly'],[4,'Contig'],[5,'Source version'],[6,'Source kind'],[7,'Source type']])fields.push({label,value:role[index]===null?'Unavailable':String(role[index])});
  else if(role[0]==='import')for(const [index,label]of [[1,'Import dataset ID'],[2,'Import schema'],[3,'Origin workspace'],[4,'Origin revision'],[5,'Assembly'],[6,'Coordinate policy'],[7,'Import format'],[8,'Original text SHA-256'],[9,'Contig catalog SHA-256'],[10,'Baseline minimums SHA-256'],[11,'Reference baseline SHA-256'],[12,'Source assembly'],[13,'Contig'],[14,'Source'],[15,'Source version'],[16,'VCF dataset identity'],[17,'Source type']])fields.push({label,value:role[index]===null?'Unavailable':String(role[index])});
 }
 add(identity);fields.push({label:'Original source identity',value:JSON.stringify(identity)});
 return Object.freeze({qualifier,fields:Object.freeze(fields.map(Object.freeze))});
}
export function sourceGroupPresentation(group,qualifier){
 const fields=[{label:'Declared shared units',value:group.units},...group.tracks.map(track=>({label:`Source ${track.id}`,value:JSON.stringify(track.identity)}))];
 return Object.freeze({qualifier,fields:Object.freeze(fields.map(Object.freeze))});
}
