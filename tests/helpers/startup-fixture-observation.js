import {STARTUP_PHASES} from '../../server/startup-diagnostic.js';
const disabled=Object.freeze({feed(){},finish(){return null;}});
// Observer for the ORIGINAL startup fixture only. Never prints raw stderr,
// paths, source contents, workspace data or arbitrary phase/field strings.
export function startupFixtureObservation(options={}){
 let write,pid,status;
 try{if(options.enabled!==true)return disabled;write=options.write??(line=>console.error(line));pid=Number.isSafeInteger(options.pid)&&options.pid>0?options.pid:null;status=['completed','submitting'].includes(options.status)?options.status:null;}catch{return disabled;}
 if(typeof write!=='function')return disabled;
 let text='',seenUnits=0,last=-1,lastTime=-1,invalid=false,overflow=false,closed=false;
 const records=[];
 function line(value){
  const prefix='BIOLENS_SERVER_STARTUP ';
  if(!value.startsWith(prefix))return;
  if(value.length>256){invalid=true;return;}
  try{
   const entry=JSON.parse(value.slice(prefix.length)),keys=Object.keys(entry),index=STARTUP_PHASES.indexOf(entry.stage);
   if(keys.length!==2||!keys.includes('stage')||!keys.includes('uptimeMs')||index<0||index<=last||typeof entry.uptimeMs!=='number'||!Number.isFinite(entry.uptimeMs)||entry.uptimeMs<0||entry.uptimeMs<lastTime){invalid=true;return;}
   last=index;lastTime=entry.uptimeMs;records.push(Object.freeze({stage:STARTUP_PHASES[index],uptimeMs:entry.uptimeMs}));
  }catch{invalid=true;}
 }
 return Object.freeze({
  feed(chunk){
   if(closed)return;
   const remaining=Math.max(0,16384-seenUnits);let value;
   if(Buffer.isBuffer(chunk)){if(chunk.length>remaining)overflow=true;seenUnits+=Math.min(remaining,chunk.length);value=chunk.subarray(0,remaining).toString('utf8');}
   else if(typeof chunk==='string'){if(chunk.length>remaining)overflow=true;value=chunk.slice(0,remaining);seenUnits+=value.length;}
   else return;
   text+=value;
   let newline;while((newline=text.indexOf('\n'))>=0){line(text.slice(0,newline).replace(/\r$/,''));text=text.slice(newline+1);}
  },
  finish(outcome){
   if(closed)return null;closed=true;if(text)line(text.replace(/\r$/,''));text='';
   const result=Object.freeze({pid,status,outcome:['listening','timeout','spawn-error','early-exit'].includes(outcome)?outcome:null,records:Object.freeze(records.slice()),invalid,overflow});
   try{write('BIOLENS_SERVER_STARTUP_OBSERVATION '+JSON.stringify(result));}catch{}
   return result;
  }
 });
}
