// Pure, local metadata only. Production must inject the actual branded store reader.
const stages=new Set(['request-queued','request-admitted','network-start','network-end','decode-start','decode-end','selected','retired']);
const order=Object.fromEntries([...stages].map((stage,index)=>[stage,index]));
const opaque=value=>value!==null&&typeof value==='object';
const freeze=value=>Object.freeze(value);
export function createRequiredReferenceTiming({readPlan,isCurrent,maxNavigations=64,maxRequests=48}={}){
  if(typeof isCurrent!=='function')throw TypeError('Explicit current navigation predicate required');
  if(typeof readPlan!=='function')throw TypeError('Actual required-plan reader required');
  for(const value of [maxNavigations,maxRequests])if(!Number.isSafeInteger(value)||value<1)throw TypeError('Bounded timing metadata required');
  const entries=new Map();let disposed=false,refused=0,dropped=0;
  function current(entry){try{return !disposed&&entry.active&&isCurrent(entry.owner)===true&&readPlan(entry.plan)===entry.descriptor;}catch{return false;}}
  function begin(owner,plan){
    if(disposed||!opaque(owner)||!opaque(plan))return null;
    let descriptor;
    try{if(isCurrent(owner)!==true)return null;descriptor=readPlan(plan);}catch{return null;}
    if(!descriptor||descriptor.kind!=='visible-sequence-required-set'||descriptor.complete!==true||typeof descriptor.cacheOnly!=='boolean'||!Array.isArray(descriptor.groups)||descriptor.groups.length>maxRequests||descriptor.cacheOnly!==!descriptor.groups.length)return null;
    const requests=new Map(),groups=[];
    try{
      for(const group of descriptor.groups){
        if(!Array.isArray(group.alternatives)||!group.alternatives.length)return null;
        const alternatives=new Set();
        for(const item of group.alternatives){
          if(!opaque(item.token)||alternatives.has(item.token)||!Number.isSafeInteger(item.early)||item.early<0||item.early>7)return null;
          alternatives.add(item.token);
          const prior=requests.get(item.token);
          if(prior&&prior.early!==item.early)return null;
          if(!prior)requests.set(item.token,{early:item.early,events:new Map(),last:null,lastOrder:-1,retired:false});
          if(requests.size>maxRequests)return null;
        }
        if(group.selected!==null&&!alternatives.has(group.selected))return null;
        groups.push({alternatives,selected:group.selected});
      }
    }catch{return null;}
    if(entries.size>=maxNavigations){
      const old=[...entries].find(([,entry])=>!current(entry));
      if(!old){refused++;return null;}entries.delete(old[0]);dropped++;
    }
    const handle=freeze({}),entry={owner,plan,descriptor,requests,groups,active:true,invalid:null,unplanned:false};
    if(!current(entry))return null;entries.set(handle,entry);return handle;
  }
  const selected=entry=>entry.groups.filter(group=>group.selected!==null).length;
  function window(entry,start,end,earlyBit,winningOnly=false){
    if(entry.invalid||!entry.requests.size)return null;
    if(winningOnly&&selected(entry)!==entry.groups.length)return null;
    const tokens=winningOnly?new Set(entry.groups.map(group=>group.selected)):entry.requests.keys();
    let first=Infinity,last=-Infinity;
    for(const token of tokens){
      const request=entry.requests.get(token);
      const a=request.events.get(start),b=request.events.get(end);
      if(request.early&earlyBit||a===undefined||b===undefined||b<a)return null;
      first=Math.min(first,a);last=Math.max(last,b);
    }
    return freeze({start:first,end:last,duration:last-first});
  }
  function complete(entry){
    return !entry.invalid&&selected(entry)===entry.groups.length&&(entry.descriptor.cacheOnly||!!window(entry,'request-queued','request-admitted',1)&&!!window(entry,'network-start','network-end',2)&&!!window(entry,'decode-start','decode-end',4));
  }
  function observe(handle,physical,stage,atMs){
    const entry=entries.get(handle);if(!entry||!current(entry))return false;
    const request=entry.requests.get(physical);
    const refuse=reason=>{entry.invalid??=reason;return false;};
    if(!request){entry.unplanned=true;return refuse('unplanned-physical-request');}
    if(!stages.has(stage)||!Number.isFinite(atMs)||atMs<0)return refuse('invalid-event');
    if(request.events.has(stage))return refuse('duplicate-stage');
    if(request.retired||order[stage]<request.lastOrder||request.last!==null&&atMs<request.last)return refuse('retired-or-reversed-event');
    const pairs={'request-admitted':'request-queued','network-end':'network-start','decode-end':'decode-start'};
    if(pairs[stage]&&request.events.has(pairs[stage])&&atMs<request.events.get(pairs[stage]))return refuse('reversed-phase');
    request.events.set(stage,atMs);request.last=atMs;request.lastOrder=order[stage];
    if(stage==='retired')request.retired=true;
    if(stage==='selected'){
      for(const group of entry.groups)if(group.alternatives.has(physical)){
        if(group.selected!==null&&group.selected!==physical)return refuse('contradictory-selection');
        group.selected=physical;
      }
    }
    return current(entry);
  }
  function snapshot(handle){
    const entry=entries.get(handle);if(!entry||!current(entry))return freeze({status:'unavailable'});
    const recordingComplete=complete(entry);
    const winningWindows=freeze({admission:window(entry,'request-queued','request-admitted',1,true),network:window(entry,'network-start','network-end',2,true),decode:window(entry,'decode-start','decode-end',4,true)});
    return freeze({status:entry.invalid?'invalid':recordingComplete?'complete':'partial',recordingComplete,
      requiredGroups:entry.groups.length,selectedGroups:selected(entry),requiredRequests:entry.requests.size,
      earlyUnknownRequests:[...entry.requests.values()].filter(request=>request.early!==0).length,
      retiredRequests:[...entry.requests.values()].filter(request=>request.retired).length,
      reason:entry.invalid,windows:freeze({admission:window(entry,'request-queued','request-admitted',1),network:window(entry,'network-start','network-end',2),decode:window(entry,'decode-start','decode-end',4)}),
      windowScope:'all-sealed-alternatives',winningWindows,winningWindowScope:'exact-selected-delivery-per-required-group',
      winningRecordingComplete:!entry.invalid&&selected(entry)===entry.groups.length&&(entry.descriptor.cacheOnly||!!winningWindows.admission&&!!winningWindows.network&&!!winningWindows.decode),unplannedPhysicalObserved:entry.unplanned,
      scope:'Inclusive essential physical-request windows, not biological readiness, paint or exclusive CPU',acceptanceEligible:false});
  }
  function retire(handle){const entry=entries.get(handle);if(!entry||!entry.active)return false;entry.active=false;return true;}
  function dispose(){disposed=true;entries.clear();}
  return {begin,observe,snapshot,retire,dispose,diagnostics:()=>freeze({retained:entries.size,maxNavigations,maxRequests,refused,dropped})};
}
