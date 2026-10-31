import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedHighlight,deferred} from './helpers/highlight-controller.js';
for(const ending of ['current','cancel','actor','source','replay','unrelated','skipped-generation'])test(`original highlight delayed own navigation activation: ${ending}`,async()=>{
 const gate=deferred();let activate,done,load;
 await mountedHighlight(async f=>{
  await f.pointer('pointerdown',0,5.05);await f.pointer('pointermove',0,3.05);await f.wheel(-120);assert.equal(f.requests.length,0);
  if(ending==='cancel')await f.escape();
  if(ending==='actor')await f.transition({userId:'other'});
  if(ending==='source')await f.transition({edit:{start:1,end:2,sequence:'C'}});
  if(ending==='replay')await f.transition({isLive:false});
  if(ending==='skipped-generation')load.current++;
  if(ending==='unrelated')await f.transition({newNavigation:{genome:'custom',chrom:'different',start:0,end:20}});
  await act(async()=>{const generation=++load.current;activate?.(generation);gate.resolve();await done;});await f.render();await f.frame();
  if(ending==='current'){assert.doesNotMatch(f.status(),/newer navigation|not saved/);await f.transition({sceneLevel:'sequence',view:{center:110,span:20}});await f.pointer('pointermove',3.05);await f.pointer('pointerup',3.05);assert.equal(f.requests.length,1);assert.equal(f.requests[0].payload.anchor.domain,'project');assert.equal(f.document.annotations.length,1);}
  else{await f.pointer('pointerup',0,3.05);assert.equal(f.requests.length,0);assert.equal(f.document.annotations.length,0);}
 },{level:'genome',actionFactory:({env,loadGeneration})=>{load=loadGeneration;env.frameWorkingDNA=(patch,options)=>{activate=options?.onActivated;done=gate.promise;return done;};return {};}});
});
