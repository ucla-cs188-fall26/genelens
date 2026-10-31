import {retainNavigationCpuSources} from './navigation-cpu-source-evidence.js';

// Optional diagnostic only. Call immediately before the ORIGINAL boundary
// gesture; stop after its ready-pick and BEFORE the original cold100ms assertion.
// No extra navigation, warm profiler, timeline or altered performance threshold.
export async function startColdNavigationCpuDiagnostic(page,testInfo){
 const session=await page.context().newCDPSession(page),pairs=[],markers=[];
 const pair=async phase=>{const before=await page.evaluate(()=>({now:performance.now(),timeOrigin:performance.timeOrigin})),raw=await session.send('Performance.getMetrics'),after=await page.evaluate(()=>({now:performance.now(),timeOrigin:performance.timeOrigin}));return {phase,before,metrics:raw.metrics.filter(row=>['Timestamp','NavigationStart'].includes(row.name)),after};};
 const marker=async phase=>page.evaluate(phase=>{function biolensColdCpuBefore(){const end=performance.now()+20;while(performance.now()<end){}}function biolensColdCpuAfter(){const end=performance.now()+20;while(performance.now()<end){}}const before=performance.now();if(phase==='before')biolensColdCpuBefore();else biolensColdCpuAfter();return {phase,functionName:phase==='before'?'biolensColdCpuBefore':'biolensColdCpuAfter',before,after:performance.now(),timeOrigin:performance.timeOrigin};},phase);
 try{await session.send('Performance.enable');await session.send('Profiler.enable');await session.send('Profiler.start');pairs.push(await pair('before-boundary'));markers.push(await marker('before'));}catch(error){await session.detach();throw error;}
 let stopping=null;
 return {stop(partial=false){
  if(stopping)return stopping;
  stopping=(async()=>{
   try{
    markers.push(await marker('after'));pairs.push(await pair('after-boundary'));
    const {profile}=await session.send('Profiler.stop');
    // Attach even if exact loaded-source retention subsequently fails.
    await testInfo.attach('diagnostic-cold-boundary-cpu-profile',{body:JSON.stringify(profile),contentType:'application/json'});
    const sources=await retainNavigationCpuSources(session,profile,page.url(),testInfo);
    const result={partial,pairs,markers,sources,qualification:'Instrumented cold-only diagnostic, not acceptance. Named20ms markers occur before the boundary gesture and after ready-pick, outside the original bytes-to-exact interval. Validate actual sampled markers/profile.startTime/timeDeltas before aligning clocks; do not assume performance.timeOrigin. Exact loaded asset text retained by original scriptId after Profiler.stop, before the original100ms assertion. Original cold and12warm gestures/thresholds remain unchanged.'};
    await testInfo.attach('diagnostic-cold-boundary-cpu-evidence',{body:JSON.stringify(result),contentType:'application/json'});return result;
   }finally{await session.detach();}
  })();return stopping;
 }};
}
