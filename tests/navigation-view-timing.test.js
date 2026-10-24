import test from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationViewTiming} from '../shared/navigation-view-timing.js';
test('only the exact accepted view object owns captured callbacks; coalesced view ABA stays retired',()=>{
 let time=0;const session=createNavigationViewTiming({isCurrent:()=>true,now:()=>++time,source:'custom-working'}),first={center:10,span:20},second={center:20,span:20};
 const a=session.recordView(first,{span:100}),b=session.recordView(second,first);assert.equal(a.isCurrent(),false);assert.equal(a.mark('exact-bases'),false);assert.equal(session.capture({...second}),null);assert.equal(session.capture(second),b);
 const c=session.recordView({...first},second);assert.equal(b.isCurrent(),false);assert.equal(session.capture(first),null);assert.equal(c.mark('base-picking-ready'),true);assert.equal(session.snapshot().samples.length,3);assert.equal(session.snapshot().counters.retired,2);assert.equal(JSON.stringify(session.snapshot()).includes('center'),false);session.dispose();assert.equal(c.isCurrent(),false);
});
test('revoked current owner cannot begin, capture or expose prior diagnostic samples',()=>{
 let live=true;const session=createNavigationViewTiming({isCurrent:()=>live}),view={span:20};session.recordView(view,{span:30});live=false;assert.equal(session.capture(view),null);assert.equal(session.recordView({span:10},view),null);assert.deepEqual(session.snapshot(),{status:'unavailable'});session.dispose();
});
