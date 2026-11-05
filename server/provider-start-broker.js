const rank={foreground:0,structure:1,evidence:2,analysis:3,background:3,completion:4,prefetch:5};
const kinds=new Set(Object.keys(rank));
const aborted=()=>Object.assign(new Error('Provider demand was released.'),{name:'AbortError'});
const capacity=()=>Object.assign(new Error('Provider admission capacity exhausted.'),{status:503,code:'PROVIDER_CAPACITY'});

/** Server-internal admission only. Callers must supply canonical principals and
 * finite trusted purposes; this module does not authorize client-supplied IDs.
 * Bounds cover retained task/subscriber metadata, not response/body heap bytes. */
export function createProviderStartBroker({now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,maxTasks=256,maxSubscribers=1024,maxPrincipals=64,maxActive=6,backgroundLimit=5,spacing=1050,burstLimit=4,aging=8400,foregroundBurst=0,burstKinds=['foreground'],report=()=>{}}={}){
 for(const value of [maxTasks,maxSubscribers,maxPrincipals,maxActive,backgroundLimit,spacing,burstLimit,aging])if(!Number.isSafeInteger(value)||value<=0)throw Error('Invalid provider broker bound.');
 if(!Number.isSafeInteger(foregroundBurst)||foregroundBurst<0||!Array.isArray(burstKinds)||!burstKinds.every(kind=>kinds.has(kind)))throw Error('Invalid provider broker bound.');
 const burstable=new Set(burstKinds);
 if(backgroundLimit>=maxActive)throw Error('Foreground transport reservation is required.');
 const tasks=new Set(),resources=new Map(),principals=new Map(),turns=[];
 let subscriberCount=0,active=0,lastStart=null,backoffUntil=0,timer=null,disposed=false,serial=0;
 // Optional foreground burst: every start spends a token refilled once per
 // spacing, so the long-run provider rate is unchanged, but an on-screen read
 // may spend saved tokens at once instead of waiting behind background spacing.
 let tokens=foregroundBurst,tokenTime=now();
 const refill=()=>{const at=now();if(at>tokenTime){tokens=Math.min(foregroundBurst,tokens+(at-tokenTime)/spacing);tokenTime=at;}};
 const foregroundWaiting=()=>[...tasks].some(task=>task.waiter&&!task.cancelled&&burstable.has(liveKind(task)));
 const bursting=()=>{if(!foregroundBurst)return false;refill();return tokens>=1&&foregroundWaiting();};
 const emit=value=>{try{report(value);}catch{/* Optional telemetry cannot alter admission. */}};
 const authorized=sub=>{try{return !sub.isCurrent||sub.isCurrent()===true;}catch{return false;}};
 const liveKind=task=>{let kind='prefetch';for(const sub of task.subscribers)if(rank[sub.kind]<rank[kind])kind=sub.kind;return kind;};
 const backgroundActive=()=>[...tasks].filter(task=>task.permit&&!task.permit.released&&liveKind(task)!=='foreground').length;
 function schedule(){
  if(disposed)return;if(timer!==null)clearTimer(timer);
  timer=null;if(![...tasks].some(task=>task.waiter&&!task.cancelled))return;
  const spacingAt=bursting()?now():lastStart===null?now():lastStart+spacing,tokenAt=foregroundBurst&&tokens<1?tokenTime+(1-tokens)*spacing:now();
  timer=setTimer(()=>{timer=null;pump();},Math.max(0,Math.ceil(Math.max(spacingAt,tokenAt)-now()),backoffUntil-now()));
 }
 function removeSubscriber(sub){
  if(sub.done)return;sub.done=true;sub.signal?.removeEventListener('abort',sub.abort);
  sub.task.subscribers.delete(sub);subscriberCount--;
  const principal=principals.get(sub.principal);if(principal&&!--principal.count){principals.delete(sub.principal);const index=turns.indexOf(sub.principal);if(index>=0)turns.splice(index,1);}
 }
 function cancelTask(task){
  if(task.cancelled)return;task.cancelled=true;if(resources.get(task.key)===task)resources.delete(task.key);
  task.controller.abort();if(task.waiter){const waiter=task.waiter;task.waiter=null;waiter.reject(aborted());}
  if(!task.started)tasks.delete(task);schedule();
 }
 function release(sub){
  if(sub.done)return;removeSubscriber(sub);sub.reject(aborted());
  if(!sub.task.subscribers.size)cancelTask(sub.task);else schedule();
 }
 function finish(task,error,value){
  task.permit?.release();if(resources.get(task.key)===task)resources.delete(task.key);tasks.delete(task);
  for(const sub of [...task.subscribers]){const current=authorized(sub);removeSubscriber(sub);if(error||task.cancelled||disposed||!current)sub.reject(error||aborted());else sub.resolve(value);}
  schedule();
 }
 function candidate(principal){
  const available=[...tasks].filter(task=>task.waiter&&!task.cancelled&&[...task.subscribers].some(sub=>sub.principal===principal.id)&&active<maxActive&&(liveKind(task)==='foreground'||backgroundActive()<backgroundLimit));
  const oldest=list=>list.sort((a,b)=>a.queuedAt-b.queuedAt||a.serial-b.serial)[0];
  const ordinary=available.filter(task=>liveKind(task)!=='foreground'&&liveKind(task)!=='prefetch');
  const aged=ordinary.filter(task=>now()-task.queuedAt>=aging&&principal.higherStarts[rank[liveKind(task)]]>=burstLimit);
  if(aged.length)return oldest(aged);
  return available.sort((a,b)=>rank[liveKind(a)]-rank[liveKind(b)]||a.queuedAt-b.queuedAt||a.serial-b.serial)[0];
 }
 function pump(){
  if(disposed)return;
  const spaced=lastStart===null||now()>=lastStart+spacing;
  if(now()<backoffUntil||!spaced&&!bursting()||foregroundBurst&&tokens<1){schedule();return;}
  // Existing permitted-start opportunity only: no permission polling timer and
  // no class/key mutation. Revoke just the stale queued subscriber.
  for(const task of [...tasks])if(task.waiter)for(const sub of [...task.subscribers])if(!authorized(sub))release(sub);
  let selected,principal;
  // Inside the spacing only a burstable (on-screen) start may spend a token, and only
  // when the aged-background fairness rule would not choose otherwise.
  for(const id of turns){const share=principals.get(id),task=share&&candidate(share);if(task&&!spaced&&!burstable.has(liveKind(task)))continue;if(task){selected=task;principal=share;break;}}
  if(!selected)return;
  const kind=liveKind(selected),waiter=selected.waiter;selected.waiter=null;
  // Exactly one selected live principal is charged, regardless of subscribers.
  turns.splice(turns.indexOf(principal.id),1);turns.push(principal.id);
  for(let level=1;level<=4;level++)principal.higherStarts[level]=rank[kind]<level?Math.min(burstLimit,principal.higherStarts[level]+1):0;
  active++;lastStart=now();if(foregroundBurst)tokens--;
  const permit={kind,released:false,release(){if(permit.released)return;permit.released=true;if(selected.permit===permit)selected.permit=null;active--;schedule();}};
  selected.permit=permit;emit({event:'start',kind,waitMs:now()-waiter.queuedAt,demandAgeMs:now()-selected.queuedAt,active});waiter.resolve(permit);schedule();
 }
 function acquire({key,principal,kind,signal,isCurrent}={},run){
  if(disposed)throw Error('Provider broker is disposed.');
  if(typeof key!=='string'||!key.length||key.length>256||typeof principal!=='string'||!principal.length||principal.length>128||!kinds.has(kind)||typeof run!=='function')throw Error('Explicit bounded provider identity and class required.');
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw Error('Native cancellation signal required.');
  if(isCurrent!==undefined&&typeof isCurrent!=='function')throw Error('Provider currentness must be a private predicate.');
  const existing=resources.get(key);
  if(subscriberCount>=maxSubscribers||!principals.has(principal)&&principals.size>=maxPrincipals||!existing&&tasks.size>=maxTasks){emit({event:'saturated',tasks:tasks.size,subscribers:subscriberCount});throw capacity();}
  if(signal?.aborted){const ready=Promise.reject(aborted());ready.catch(()=>{});return {ready,release(){}};}
  const task=existing||{key,serial:++serial,queuedAt:now(),controller:new AbortController(),subscribers:new Set(),waiter:null,permit:null,cancelled:false,started:false};
  let resolve,reject;const ready=new Promise((yes,no)=>{resolve=yes;reject=no;});ready.catch(()=>{});
  const sub={task,principal,kind,signal,isCurrent,resolve,reject,done:false};sub.abort=()=>release(sub);
  if(!principals.has(principal)){principals.set(principal,{id:principal,count:0,higherStarts:[0,0,0,0,0]});turns.push(principal);}principals.get(principal).count++;
  subscriberCount++;task.subscribers.add(sub);signal?.addEventListener('abort',sub.abort,{once:true});
  if(!existing){
   tasks.add(task);resources.set(key,task);
   const context={signal:task.controller.signal,isCurrent:()=>!disposed&&!task.cancelled&&[...task.subscribers].some(authorized),
    startAttempt(){
     if(disposed||task.cancelled||!task.subscribers.size)return Promise.reject(aborted());
     if(task.waiter||task.permit)return Promise.reject(Error('Provider attempt already waiting or active.'));
     const promise=new Promise((yes,no)=>{task.waiter={resolve:yes,reject:no,queuedAt:now()};});schedule();return promise;
    }};
   Promise.resolve().then(()=>{if(task.cancelled||disposed)throw aborted();task.started=true;return run(context);}).then(value=>finish(task,null,value),error=>finish(task,error));
  }else schedule();
  return {ready,coalesced:!!existing,release:()=>release(sub)};
 }
 function dispose(){if(disposed)return;disposed=true;if(timer!==null)clearTimer(timer);timer=null;for(const task of [...tasks])for(const sub of [...task.subscribers])release(sub);}
 return {acquire,dispose,deferUntil(until){if(!Number.isFinite(until))throw Error('Finite provider backoff required.');backoffUntil=Math.max(backoffUntil,Math.min(now()+60000,until));if(foregroundBurst){refill();tokens=Math.min(tokens,1);tokenTime=Math.max(tokenTime,backoffUntil);}schedule();},stats:()=>({tasks:tasks.size,subscribers:subscriberCount,principals:principals.size,active,backgroundActive:backgroundActive(),disposed})};
}
