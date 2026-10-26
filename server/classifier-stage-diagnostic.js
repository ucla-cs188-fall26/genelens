// Diagnostic protocol only; no scientific inputs/results or process authority.
const PREFIX='BIOLENS_CLASSIFIER_STAGE ';
const STAGES=['startup','stdin-begin','stdin-end','import-numeric-begin','import-numeric-end','evidence-begin','evidence-end','array-load-begin','array-load-end','predict-begin','predict-end','output-begin','output-end'];
const RECORD=/^\{\s*"stage"\s*:\s*"([a-z-]+)"\s*,\s*"elapsedMs"\s*:\s*((?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)\s*\}$/;

// Reported filename provenance only: never retain an installation/user prefix.
function packageFrame(path){
 const parts=path.replaceAll('\\','/').split('/'),site=parts.lastIndexOf('site-packages');
 const index=site>=0?site+1:parts.findIndex(part=>['numpy','scipy','sklearn','pandas'].includes(part));
 if(index<0||!['numpy','scipy','sklearn','pandas'].includes(parts[index]))return {};
 const relative=parts.slice(index),module=relative.join('/');
 if(relative.length<2||relative.length>9||module.length>120||relative.some(part=>!part||part==='.'||part==='..'||!/^[A-Za-z0-9_.-]+$/.test(part)))return {};
 return {module,origin:site>=0?'site-packages':'package-path'};
}

export function createClassifierStageCapture(){
 let pending='',mode='pending',stderr='',invalid=false,overflow=false,finished=false;
 const records=[],stack=[];let readingStack=false,sawDump=false,sawThread=false,observedFrames=0,seventhOrdinal=0;
 function observeStack(line){
  if(/^Timeout \(0:00:25\)!\r?$/.test(line)){readingStack=!sawDump;sawDump=true;return;}
  if(!readingStack)return;
  if(/^(?:Current thread|Thread) 0x[0-9a-f]+(?: \(most recent call first\))?:\r?$/i.test(line)){
   if(sawThread||observedFrames>0)readingStack=false;else sawThread=true;return;
  }
  // Count syntactic frame records before privacy rejection. Only the first
  // traceback section is eligible; optional lookahead never exceeds64 records.
  const match=/^\s*File "([^"\r\n]+)", line (\d+) in ([^\r\n]+)\r?$/.exec(line);if(!match)return;
  observedFrames++;if(observedFrames>=64)readingStack=false;
  const file=match[1].replaceAll('\\','/').split('/').at(-1),number=Number(match[2]);
  if(file.length>100||!Number.isSafeInteger(number)||number<1||!/^[A-Za-z0-9_<>.:-]{1,80}$/.test(match[3]))return;
  if(!/^[A-Za-z0-9_. -]+\.(?:py|pyx)$/.test(file)&&!/^<frozen [A-Za-z0-9_.]+>$/.test(file))return;
  const frame={file,line:number,function:match[3],...packageFrame(match[1])};
  if(stack.length<8){stack.push(frame);if(stack.length===7)seventhOrdinal=observedFrames;if(stack.length===8&&stack.some(value=>!value.file.startsWith('<frozen ')))readingStack=false;return;}
  if(frame.module||file==='numeric-predictor.py'||file==='predict-classifier.py'){
   stack[7]={...frame,omittedBefore:observedFrames-seventhOrdinal-1};readingStack=false;
  }
 }
 const ordinary=value=>{stderr=(stderr+value).slice(-2000);};
 function record(value){
  const match=RECORD.exec(value.slice(PREFIX.length)),elapsed=match?Number(match[2]):NaN;
  if(invalid||value.includes('\r')||!match||records.length>=13||match[1]!==STAGES[records.length]||!Number.isFinite(elapsed)||elapsed<0||records.length&&elapsed<records.at(-1).elapsedMs){invalid=true;return;}
  records.push({stage:match[1],elapsedMs:elapsed});
 }
 function fragment(value,end){
  if(mode==='ordinary')ordinary(value);
  else if(mode==='pending'){
   pending+=value;
   if(pending.length>256){
    if(pending.startsWith(PREFIX)){invalid=true;overflow=true;mode='discard';}
    else {ordinary(pending);mode='ordinary';}
    pending='';
   }
  }
  if(!end)return;
  if(mode==='pending'){
   observeStack(pending);
   // Windows text stderr uses CRLF. Remove only its one delimiter CR;
   // embedded/extra CR remains invalid and ordinary stderr is byte-for-text intact.
   if(pending.startsWith(PREFIX))record(pending.endsWith('\r')?pending.slice(0,-1):pending);
   else ordinary(pending+'\n');
  }
  else if(mode==='ordinary')ordinary('\n');
  pending='';mode='pending';
 }
 function feed(chunk){
  if(finished)return;
  // Decode/process at most8192 supplied bytes/characters at once. A long
  // diagnostic line is discarded, not copied into the ordinary stderr tail.
  for(let offset=0;offset<chunk.length;offset+=8192){
   const value=typeof chunk==='string'?chunk.slice(offset,offset+8192):chunk.subarray(offset,offset+8192).toString('utf8');
   const parts=value.split('\n');for(let index=0;index<parts.length;index++)fragment(parts[index],index<parts.length-1);
  }
 }
 function finish(){
  if(finished)return;finished=true;
  if(mode==='pending'&&pending.startsWith(PREFIX)){invalid=true;pending='';}
  else if(mode==='pending')ordinary(pending);
  pending='';
 }
 const status=()=>({records:records.map(value=>({...value})),last:invalid||!records.length?null:{...records.at(-1)},invalid,overflow,complete:!invalid&&records.length===13,stderr,stack:stack.map(value=>({...value}))});
 return Object.freeze({feed,finish,status});
}
