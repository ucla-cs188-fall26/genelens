import {test,expect} from '@playwright/test';

test('actual browser long-task API supplies bounded local numerical observations',async({page},testInfo)=>{
 // Same-origin blank host isolates the actual helper/native API from app jobs.
 // The deliberate blocking task is a probe, never a responsiveness benchmark.
 await page.route('**/long-task-observer-probe',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local performance observation probe</title>'}));
 await page.goto('/long-task-observer-probe');
 const result=await page.evaluate(async()=>{
  const {observeNavigationLongTasks}=await import('/shared/navigation-long-tasks.js');
  let current=true;const observation=observeNavigationLongTasks({isCurrent:()=>current});
  const before=observation.snapshot();
  try{
   await new Promise(resolve=>setTimeout(resolve,0));
   const end=performance.now()+80;while(performance.now()<end){}
   const deadline=performance.now()+5000;
   while(observation.snapshot().count===0&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,25));
   const after=observation.snapshot();current=false;
   return {supported:PerformanceObserver.supportedEntryTypes.includes('longtask'),before,after,retired:observation.snapshot()};
  }finally{observation.dispose();}
 });
 expect(result.supported).toBe(true);expect(result.before.status).toBe('observing');expect(result.before.count).toBe(0);
 expect(result.after.status).toBe('observing');expect(result.after.count).toBeGreaterThan(0);expect(result.after.maxDurationMs).toBeGreaterThanOrEqual(50);expect(result.after.totalDurationMs).toBeGreaterThanOrEqual(result.after.maxDurationMs);expect(result.after.countsAreLowerBounds).toBe(true);
 expect(result.retired).toEqual({status:'unavailable',count:null});expect(Object.keys(result.after).sort()).toEqual(['count','countsAreLowerBounds','discardedEntries','maxDurationMs','scope','status','totalDurationMs'].sort());
 await testInfo.attach('native-numerical-observation',{body:JSON.stringify(result),contentType:'application/json'});
});
