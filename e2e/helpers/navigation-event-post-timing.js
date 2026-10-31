// Observation only: no request/response bodies, headers, source IDs or URLs kept.
// Playwright Request.timing: startTime is Unix epoch ms; other fields are ms
// relative to startTime, -1 unavailable. Observe actual requestfinished for EOF.
export function observeNavigationEventPostTiming(page){
 const rows=[],membership=new WeakMap(),limit=64;let dropped=0,stopped=false;
 const finite=value=>Number.isFinite(value)&&value>=0?value:null;
 const timing=request=>{try{const t=request.timing();return {startEpochMs:Number.isFinite(t.startTime)&&t.startTime>0?t.startTime:null,requestStartOffsetMs:finite(t.requestStart),responseStartOffsetMs:finite(t.responseStart),responseEndOffsetMs:finite(t.responseEnd)};}catch{return {startEpochMs:null,requestStartOffsetMs:null,responseStartOffsetMs:null,responseEndOffsetMs:null};}};
 const requestStarted=request=>{
  if(stopped||request.method()!=='POST')return;
  let matches=false;try{matches=/^\/api\/workspaces\/[^/]+\/events$/.test(new URL(request.url()).pathname);}catch{}
  if(!matches)return;if(rows.length===limit){dropped++;return;}
  const row={ordinal:rows.length+1,route:'/api/workspaces/:workspace/events',eventType:'uninspected',state:'requested',status:null,timing:timing(request)};rows.push(row);membership.set(request,row);
 };
 const responded=response=>{if(stopped)return;const row=membership.get(response.request());if(row){row.state='response';row.status=response.status();row.timing=timing(response.request());}};
 const finished=request=>{if(stopped)return;const row=membership.get(request);if(row){row.state='finished';row.timing=timing(request);}};
 const failed=request=>{if(stopped)return;const row=membership.get(request);if(row){row.state='failed';row.timing=timing(request);}};
 page.on('request',requestStarted);page.on('response',responded);page.on('requestfinished',finished);page.on('requestfailed',failed);
 return {stop(actualPhaseTimeOrigin){
  stopped=true;page.off('request',requestStarted);page.off('response',responded);page.off('requestfinished',finished);page.off('requestfailed',failed);
  const origin=Number.isFinite(actualPhaseTimeOrigin)?actualPhaseTimeOrigin:null;
  return {limit,dropped,browserPerformanceTimeOrigin:origin,provenance:'Raw Playwright request.timing.startTime is Unix epoch ms. Browser timeOrigin is the actual existing input-phase capture value. Derived performanceNow=startEpochMs-timeOrigin; response EOF adds responseEndOffsetMs ONLY after requestfinished. Neither is navigation intent.started. No event body inspected, so eventType remains uninspected.',rows:rows.map(row=>{const start=origin!==null&&row.timing.startEpochMs!==null?row.timing.startEpochMs-origin:null;return {...row,performanceNow:{start,responseEnd:row.state==='finished'&&start!==null&&row.timing.responseEndOffsetMs!==null?start+row.timing.responseEndOffsetMs:null},complete:row.state==='finished'&&row.timing.responseEndOffsetMs!==null};})};
 }};
}
