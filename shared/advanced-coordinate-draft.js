// UI parsing only. These values never replace the original producer's target
// validation, actor/source ownership, or exact selection-write receipt.
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export function coordinateDraftFields(range,convention='internal'){
 return {start:String(range.start+(convention==='human'?1:0)),end:String(range.end)};
}
export function coordinateDraftValue(raw,length,{convention='internal',field='start',mode}={}){
 if(!Number.isSafeInteger(length)||length<0)return {status:'unavailable'};
 if(typeof raw!=='string'||!decimal.test(raw.trim()))return {status:'incomplete'};
 const value=Number(raw);
 const minimum=convention==='human'?1:0,maximum=length+(convention==='human'&&field==='start'&&mode==='insert'?1:0);
 return Number.isSafeInteger(value)&&value>=minimum&&value<=maximum?{status:'ready',value}:{status:'invalid'};
}
export function coordinateDraftRange({start,end,length,mode,convention='internal'}){
 const first=coordinateDraftValue(start,length,{convention,field:'start',mode});if(first.status!=='ready')return first;
 const offset=first.value-(convention==='human'?1:0);
 // Explicit Insert owns only its boundary; raw End remains untouched.
 if(mode==='insert')return {status:'ready',range:{start:offset,end:offset}};
 const last=coordinateDraftValue(end,length,{convention,field:'end',mode});if(last.status!=='ready')return last;
 return last.value<first.value?{status:'invalid'}:{status:'ready',range:{start:offset,end:last.value}};
}
export function coordinateBoundaryDescription(offset,length){
 if(!Number.isSafeInteger(offset)||offset<0||length!==undefined&&(!Number.isSafeInteger(length)||length<0||offset>length))return null;
 if(length===0)return 'the empty sequence';
 if(offset===0)return 'before the first base (base 1)';
 if(offset===length)return `after the last base (base ${length})`;
 return `between bases ${offset} and ${offset+1}`;
}
export function coordinateInsertionLabel(offset,length){
 if(!Number.isSafeInteger(length))return null;
 const description=coordinateBoundaryDescription(offset,length);
 return description===null?null:length===0?'Insert into the empty sequence.':`Insert ${description}.`;
}
