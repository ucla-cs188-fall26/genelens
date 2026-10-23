import {test,expect} from '@playwright/test';

test('real module Worker cooperatively cancels old motifs and publishes only newest exact science',async({page},testInfo)=>{
 await page.route('**/__biolens_owned_worker_probe.html',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Owned worker protocol probe</title>'}));
 await page.goto('/__biolens_owned_worker_probe.html');
 let receipt;
 try{
  receipt=await page.evaluate(async()=>{
   const {createLatestOnlyController}=await import('/shared/latest-only-controller.js');
   const {runAutomaticAnalysis:original}=await import('/tests/helpers/automatic-analysis-original.js');
   const input=sequence=>({owner:'synthetic-owned-worker',domain:'project',state:{genome:'custom',chrom:'construct',start:0,sequence,reference:sequence,sourceVersion:'fixture-v1'},settings:{motifs:true,collection:'restriction-v1',orfs:false,guides:false,primers:false,suppressTranscriptLayer:true}});
   const worker=new Worker('/src/automatic-analysis.worker.js',{type:'module'});
   const records=[],sent=[],published=[];let queue,timer,overflow=false,terminated=false,settled=false,oldId,newId;
   const record=(kind,id)=>{if(records.length>=32){overflow=true;throw Error('Protocol metadata overflow');}records.push({kind,id});};
   let resolve,reject;const completion=new Promise((yes,no)=>{resolve=yes;reject=no;});
   const fail=()=>{if(!settled){settled=true;reject(Error('Native worker protocol refused'));}};
   let exact=false,staleIgnored=true;
   try{
    timer=setTimeout(fail,20000); // finite refusal boundary, not a performance gate
    const newest=input('GAATTCACGT');
    queue=createLatestOnlyController({
     send:task=>{sent.push(task.id);record('send',task.id);worker.postMessage(task);},
     cancel:task=>{record('cancel',task.id);worker.postMessage({type:'cancel',id:task.id});},
     publish:message=>{
      published.push(message.id);record('publish',message.id);
      if(message.error||message.id!==newId){fail();return;}
      exact=JSON.stringify(message.result)===JSON.stringify(original(newest,new Map()));
      if(!settled){settled=true;resolve();}
     },
    });
    worker.onerror=event=>{event.preventDefault();fail();};
    worker.onmessage=({data})=>{
     try{
      const kind=data.cancelled===true?'cancelled':data.result?'result':'error';record(kind,data.id);
      if(data.cancelled===true){
       // Native stale/unknown requests precede dispatch of newest task. Its
       // completion therefore provides a FIFO processing barrier, not a sleep.
       worker.postMessage({type:'cancel',id:data.id});worker.postMessage({type:'cancel',id:999});
      }
      if(data.id!==oldId&&data.id!==newId)staleIgnored=false;
      queue.complete(data);
     }catch{fail();}
    };
    worker.postMessage({type:'cancel',id:999}); // idle unknown must not run science
    oldId=queue.submit({key:'old-synthetic',input:input('GAATTCACGT'.repeat(3000))});
    worker.postMessage({type:'cancel',id:999}); // active unknown must not retire old
    newId=queue.submit({key:'new-synthetic',input:newest});
    worker.postMessage({type:'cancel',id:oldId}); // duplicate matching cancellation
    await completion;
    const snapshot=queue.snapshot();
    return {schema:'biolens-owned-native-worker-probe/1',diagnostic:true,acceptance:false,
     exact,overflow,staleIgnored,sent,published,records,active:snapshot.active,pending:snapshot.pending,
     cancelledOld:records.filter(row=>row.kind==='cancelled'&&row.id===oldId).length,
     oldResults:records.filter(row=>row.kind==='result'&&row.id===oldId).length,
     resultCount:records.filter(row=>row.kind==='result').length};
   }finally{
    clearTimeout(timer);queue?.dispose();worker.onmessage=null;worker.onerror=null;worker.terminate();terminated=true;
    // This receipt contains only bounded protocol metadata, never keys or DNA.
    globalThis.__ownedWorkerProbeCleanup={terminated,recordCount:records.length,overflow};
   }
  });
  expect(receipt.overflow).toBe(false);expect(receipt.exact).toBe(true);expect(receipt.staleIgnored).toBe(true);
  expect(receipt.sent).toEqual([1,2]);expect(receipt.published).toEqual([2]);expect(receipt.cancelledOld).toBe(1);
  expect(receipt.oldResults).toBe(0);expect(receipt.resultCount).toBe(1);expect(receipt.active).toBeNull();expect(receipt.pending).toBeNull();
 }finally{
  const cleanup=await page.evaluate(()=>globalThis.__ownedWorkerProbeCleanup??null).catch(()=>null);
  await testInfo.attach('owned-worker-protocol-metadata',{contentType:'application/json',body:Buffer.from(JSON.stringify({receipt:receipt??null,cleanup}))});
  expect(cleanup?.terminated).toBe(true);expect(cleanup?.overflow).toBe(false);
 }
});
