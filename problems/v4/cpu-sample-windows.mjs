/** Timestamp membership weights, never exact execution-time measurements. */
export function chronologicalCpuSamples(profile){
 if(!Number.isFinite(profile.startTime)||!Number.isFinite(profile.endTime)||profile.endTime<profile.startTime||!Array.isArray(profile.samples)||!Array.isArray(profile.timeDeltas)||profile.samples.length!==profile.timeDeltas.length)throw Error('Malformed CPU sample arrays or capture bounds.');
 let timestamp=profile.startTime;
 const negativeDeltas=[];
 const samples=profile.samples.map((id,index)=>{
  const delta=profile.timeDeltas[index];if(!Number.isFinite(delta))throw Error('Non-finite CPU sample delta.');timestamp+=delta;
  if(delta<0)negativeDeltas.push({index,id,deltaUs:delta});
  return {id,index,rawDeltaUs:delta,timestampUs:timestamp,timestamp:timestamp/1000};
 });
 samples.sort((a,b)=>a.timestampUs-b.timestampUs||a.index-b.index);
 let previous=profile.startTime,movedSamples=0,duplicateTimestamps=0;
 for(const [index,sample] of samples.entries()){
  if(sample.timestampUs<previous)throw Error('CPU timestamp precedes profile start.');
  sample.delta=(sample.timestampUs-previous)/1000;if(index>0&&sample.timestampUs===previous)duplicateTimestamps++;previous=sample.timestampUs;if(sample.index!==index)movedSamples++;
 }
 const outsideProfileBounds=samples.filter(sample=>sample.timestampUs<profile.startTime||Number.isFinite(profile.endTime)&&sample.timestampUs>profile.endTime).map(sample=>({index:sample.index,id:sample.id,timestampUs:sample.timestampUs}));
 return {samples,quality:{rawSamples:profile.samples.length,retainedSamples:samples.length,negativeDeltas,movedSamples,duplicateTimestamps,outsideProfileBounds,normalization:'Build absolute timestamps using every raw signed delta; stable-sort timestamp/sample-ID pairs. Assign nonnegative preceding timestamp differences for membership weights. No samples removed and no exact execution-time claim.',primaryReference:'https://chromium.googlesource.com/devtools/devtools-frontend/+/9a696c4e723caa3c7e1f78886da353f1f06a79b0/front_end/core/sdk/CPUProfileDataModel.ts'}};
}

export function weightCpuSamples(samples,nodes,windows){
 const weights=new Map();let certain=0,possible=0;
 for(const sample of samples){
  if(!Number.isFinite(sample.delta)||sample.delta<0)throw Error('Normalize signed CPU deltas before assigning membership weights.');
  const definitely=windows.some(w=>sample.browserLow>=w.start&&sample.browserHigh<=w.endLow);
  const possibly=windows.some(w=>w.endHigh>=w.start&&sample.browserHigh>=w.start&&sample.browserLow<=w.endHigh);
  if(!possibly)continue;
  possible+=sample.delta;if(definitely)certain+=sample.delta;
  const f=nodes.get(sample.id)||{},key=JSON.stringify([f.functionName,f.url,f.lineNumber,f.columnNumber]);
  const record=weights.get(key)||{function:f.functionName||'(anonymous)',url:f.url||'',line:f.lineNumber>=0?f.lineNumber+1:null,column:f.columnNumber>=0?f.columnNumber+1:null,certainSampleWeightMs:0,possibleSampleWeightMs:0};
  record.possibleSampleWeightMs+=sample.delta;if(definitely)record.certainSampleWeightMs+=sample.delta;weights.set(key,record);
 }
 return {certainSampleWeightMs:certain,possibleSampleWeightMs:possible,frames:[...weights.values()].sort((a,b)=>b.possibleSampleWeightMs-a.possibleSampleWeightMs)};
}

export function operationCpuWindows(operation){
 const entry=operation.entries?.[0];
 if(operation.entries?.length!==1||!entry||![entry.startTime,entry.processingStart,entry.processingEnd,operation.duration].every(Number.isFinite))throw Error('One attributed finite Event Timing entry is required.');
 const finishLow=entry.startTime+Math.max(0,operation.duration-4),finishHigh=entry.startTime+operation.duration+4;
 return [
  {phase:'whole-interaction',start:entry.startTime,endLow:finishLow,endHigh:finishHigh},
  {phase:'native-event-processing',start:entry.processingStart,endLow:entry.processingEnd,endHigh:entry.processingEnd},
  {phase:'after-native-event-processing',start:entry.processingEnd,endLow:finishLow,endHigh:finishHigh}
 ];
}
