import test from 'node:test';
import assert from 'node:assert/strict';
import {createStagedSceneEvidenceReader,readSceneProjectionGate} from '../src/staged-scene-evidence.js';
import {sceneScheduler} from './helpers/staged-scene-fixture.js';
test('same-window fullOverflow presentation mode rebuilds only selection and retires original scientific output',async()=>{
 const scheduler=sceneScheduler(),reader=createStagedSceneEvidenceReader({scheduler,workQuantum:17}),track={id:'gapped',kind:'conservation',features:Array.from({length:512},(_,i)=>({id:'g'+i,start:i*.12,end:i*.12+.01,value:i%7-3}))},input={owner:{},isCurrent:()=>true,tracks:[track],min:0,max:72,limit:160,fullOverflow:false};
 try{reader.commit(input);await scheduler.drain();const ordinary=reader.read(input).tracks[0];assert.equal(ordinary.features.length,160);assert.equal(ordinary.overflow.length,352);const old=readSceneProjectionGate(ordinary);assert.equal(old.isCurrent(),true);const gene={...input,fullOverflow:true};reader.commit(gene);assert.equal(old.isCurrent(),false);assert.equal(reader.read(gene).status,'pending');await scheduler.drain();const full=reader.read(gene).tracks[0];assert.deepEqual(full.features,ordinary.features);assert.equal(full.overflow.length,512,'original Gene mode keeps every projected row in full overflow');reader.commit(input);assert.equal(readSceneProjectionGate(full).isCurrent(),false);await scheduler.drain();assert.equal(reader.read(input).tracks[0].overflow.length,352);
 }finally{reader.dispose();}
});
