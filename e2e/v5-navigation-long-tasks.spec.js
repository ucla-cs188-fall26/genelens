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

test('actual navigation recorder receives delayed native observations without inventing readiness',async({page},testInfo)=>{
 await page.route('**/long-task-overlap-probe',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local navigation observation probe</title>'}));
 await page.goto('/long-task-overlap-probe');
 const result=await page.evaluate(async()=>{
  const {createNavigationViewTiming}=await import('/shared/navigation-view-timing.js');
  const timing=createNavigationViewTiming({isCurrent:()=>true}),stop=timing.observeLongTasks();
  try{
   const navigation=timing.recordView({span:96},{span:1000});
   await new Promise(resolve=>setTimeout(resolve,0));
   const end=performance.now()+80;while(performance.now()<end){}
   navigation.finalize(); // The native task report can be delivered after this.
   const deadline=performance.now()+5000;
   while(!timing.snapshot().samples[0].longTasks?.count&&performance.now()<deadline)await new Promise(resolve=>setTimeout(resolve,25));
   return timing.snapshot();
  }finally{stop();timing.dispose();}
 });
 expect(result.samples).toHaveLength(1);const sample=result.samples[0];expect(sample.status).toBe('completed');expect(sample.longTasks.count).toBeGreaterThan(0);expect(sample.longTasks.totalOverlapMs).toBeGreaterThan(0);expect(sample.longTasks.countsAreLowerBounds).toBe(true);expect(sample.longTasks.scope).toContain('no causal');
 expect(sample.stages['exact-bases']).toBeNull();expect(sample.stages['base-picking-ready']).toBeNull();expect(sample.stages['enabled-layers-complete']).toBeNull();
 expect(sample.longTasks.count).toBeLessThanOrEqual(result.longTasks.count);expect(sample.longTasks.totalOverlapMs).toBeLessThanOrEqual(result.longTasks.totalDurationMs);
 await testInfo.attach('native-navigation-time-overlap',{body:JSON.stringify(result),contentType:'application/json'});
});
