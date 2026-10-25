// UI parsing only. These values never replace the original producer's target
// validation, actor/source ownership, or exact selection-write receipt.
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export function coordinateDraftValue(raw,length){
 if(!Number.isSafeInteger(length)||length<0)return {status:'unavailable'};
 if(typeof raw!=='string'||!decimal.test(raw.trim()))return {status:'incomplete'};
 const value=Number(raw);
 return Number.isSafeInteger(value)&&value>=0&&value<=length?{status:'ready',value}:{status:'invalid'};
}
export function coordinateDraftRange({start,end,length,mode}){
 const first=coordinateDraftValue(start,length);if(first.status!=='ready')return first;
 // Explicit Insert owns only its boundary; raw End remains untouched.
 if(mode==='insert')return {status:'ready',range:{start:first.value,end:first.value}};
 const last=coordinateDraftValue(end,length);if(last.status!=='ready')return last;
 return last.value<first.value?{status:'invalid'}:{status:'ready',range:{start:first.value,end:last.value}};
}
