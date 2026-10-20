import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createViewportEvidenceReader,createEvidenceSelectionReader,projectViewportEvidence,selectViewportEvidence} from '../src/evidence-projection-cache.js';
import {visibleEvidenceFragments} from '../src/scene-targets.js';
import {isSignalTrack,projectSignal,projectIntervals,signalMaximum} from '../src/track-projection.js';
import {withoutDisplayedGuideSites} from '../shared/guide-presentation.js';
const same=(a,b)=>Boolean(a&&b&&(a.id&&b.id?a.id===b.id:a.name===b.name&&(a.recordStart??a.start)===(b.recordStart??b.start)));
function oracle(input,selected,fullOverflow){
  return input.tracks.filter(t=>(!input.excludeGenes||t.kind!=='genes')&&input.overlays[t.kind]!==false&&input.overlays[t.id]!==false).map(track=>{
    const visible=visibleEvidenceFragments(input.displayedGuides?withoutDisplayedGuideSites(track,input.displayedGuides):track.features||[],input.min,input.max),signal=isSignalTrack(track);
    const projected=signal?projectSignal(visible,input.min,input.max,input.limit):projectIntervals(visible,input.min,input.max,input.limit);
    const exact=visible.find(f=>same(f,selected));if(exact&&!projected.some(f=>same(f,exact)))projected.unshift(exact);
    const index=projected.findIndex(f=>same(f,selected));
    return {...track,signal,maximum:input.maxima?input.maxima.get(track.id):signalMaximum(track.features,track),features:index>=input.limit?[projected[index],...projected.slice(0,input.limit-1)]:projected.slice(0,input.limit),overflow:projected.length>input.limit?(fullOverflow?projected:projected.slice(input.limit)):[],truncated:track.truncated||projected.length>input.limit,visibleCount:visible.length};
  });
}
const features=Array.from({length:120},(_,i)=>({id:'f'+i,name:'record'+i,start:i*3,end:i*3+8,value:i%3===0?0:i%2?-i:i,...(i%7?{}:{mappedSegments:[{start:i*3,end:i*3+2},{start:i*3+5,end:i*3+8}]})}));
test('viewport cache preserves original selected-record, signed signal, fragment and overflow semantics',()=>{
  const tracks=[{id:'signal',kind:'signal',type:'bigWig',features,scaleLock:[-20,30]},{id:'interval',kind:'custom',features},{id:'genes',kind:'genes',features}];
  for(const fullOverflow of [false,true])for(const limit of [1,3,40])for(const min of [0,90,200]){
    const input={tracks,overlays:{},min,max:min+140,limit,excludeGenes:fullOverflow};
    const reader=createViewportEvidenceReader(),selectionReader=createEvidenceSelectionReader(),projection=reader(input),snapshot=structuredClone(projection);
    for(const selected of [null,features[0],features[32],features[70],{kind:'Selection',name:'Selected sequence',start:min+3,end:min+4},null]){
      assert.deepEqual(selectViewportEvidence(reader({...input,selected}),selected,limit,{fullOverflow}),oracle(input,selected,fullOverflow));
      assert.deepEqual(selectionReader(reader({...input,selected}),selected,limit,{fullOverflow}),oracle(input,selected,fullOverflow));
      assert.equal(reader(input),projection);assert.deepEqual(projection,snapshot);
    }
  }
});

test('nonmatching native selection preserves exact track arrays; evidence ordering and every new projection invalidate',()=>{
  const records=[{id:'a',start:0,end:1},{id:'b',start:2,end:3},{id:'c',start:4,end:5}];
  const projection=[{track:{id:'track',kind:'custom',sourceVersion:'v1'},visible:records,projected:records,signal:false,maximum:1}];
  const reader=createEvidenceSelectionReader(),first=reader(projection,null,2);
  for(let i=0;i<20;i++)assert.equal(reader(projection,{kind:'Selection',name:'Selected sequence',start:i,end:i+1},2),first);
  const exact=reader(projection,{id:'c'},2);assert.notEqual(exact,first);assert.deepEqual(exact[0].features,[records[2],records[0]]);
  assert.equal(reader(projection,{id:'c',irrelevant:'label'},2),exact);
  const deselected=reader(projection,null,2);assert.deepEqual(deselected,first);assert.notEqual(deselected,exact);
  for(const patch of [{track:{...projection[0].track,sourceVersion:'v2'}},{track:{...projection[0].track,scaleLock:[-10,10]}},{maximum:7},{visible:records.map(x=>({...x})),projected:records.map(x=>({...x}))},{projected:[records[1],records[0],records[2]]}]){
    const old=reader(projection,null,2),changed=reader([{...projection[0],...patch}],null,2);
    assert.notEqual(changed,old);assert.notEqual(changed[0].features,old[0].features);assert.deepEqual(changed,selectViewportEvidence([{...projection[0],...patch}],null,2));
  }
  const sameProjection=reader(projection,null,2);
  assert.notEqual(reader(projection,null,2,{fullOverflow:true}),sameProjection);
  assert.notEqual(reader(projection,null,3),sameProjection);
  assert.notEqual(createEvidenceSelectionReader()(projection,null,2),sameProjection,'mounted readers do not share retained owner state');
});
test('only actual per-track viewport projection dependencies invalidate retained visible tracks',()=>{
  let calls=0;const reader=createViewportEvidenceReader(input=>{calls++;return projectViewportEvidence(input);});
  const input={tracks:[{id:'a',kind:'custom',features}],overlays:{},min:0,max:100,limit:10};
  const first=reader(input);
  for(let i=0;i<20;i++)assert.equal(reader({...input,selected:{start:i},layout:i%2?'studio':'immersive'}),first);
  assert.equal(calls,1);
  for(const patch of [{tracks:[...input.tracks]},{overlays:{}},{excludeGenes:true},{displayedGuides:[]}]){assert.equal(reader({...input,...patch}),first);assert.equal(calls,1);}
  for(const patch of [{min:1},{max:200},{limit:3},{maxima:new Map([['a',5]])}]){
    reader(input);const before=calls;reader({...input,...patch});assert.equal(calls,before+1);
  }
  reader(input);const before=calls;assert.deepEqual(reader({...input,overlays:{a:false}}),[]);assert.equal(calls,before);
  reader(input);assert.equal(calls,before+1,'hidden track was discarded, not retained indefinitely');
});

test('guide suppression and changed immutable source/scale use fresh projection without mutating old output',()=>{
  const input={tracks:[{id:'guides',kind:'custom',presentation:'guide-binding-sites',runId:'r',features:[{id:'a',sourceRecordId:'a',start:1,end:5},{id:'b',sourceRecordId:'b',start:6,end:10}]}],overlays:{},min:0,max:20,limit:1,displayedGuides:[{runId:'r',g:{id:'a'}}],maxima:new Map([['guides',7]])};
  const reader=createViewportEvidenceReader(),first=reader(input),snapshot=structuredClone(first);
  assert.deepEqual(selectViewportEvidence(first,{id:'b'},1),oracle(input,{id:'b'},false));
  assert.equal(first[0].visible.length,1);
  const changed={...input,tracks:input.tracks.map(t=>({...t,sourceVersion:'new',features:[...t.features,{id:'c',start:11,end:15}]})),maxima:new Map([['guides',9]])};
  assert.deepEqual(selectViewportEvidence(reader(changed),{id:'c'},1),oracle(changed,{id:'c'},false));
  assert.deepEqual(first,snapshot);
});

test('scientific layer insertion/removal reuses measured projections and selected outputs with exact oracle values',()=>{
  const measured={id:'measured',kind:'conservation',type:'bigWig',features,scaleLock:[-20,30]},gene={id:'gene',kind:'genes',features};
  const scientific={id:'automatic-motifs',kind:'custom',features:[{id:'hit',start:5,end:10}]};
  let calls=0;const read=createViewportEvidenceReader(input=>{calls++;return projectViewportEvidence(input);}),select=createEvidenceSelectionReader();
  const base={tracks:[measured,gene],overlays:{},min:0,max:140,limit:10};
  const p=read(base),s=select(p,null,10);assert.equal(calls,2);
  const added={...base,tracks:[measured,scientific,gene],maxima:null,displayedGuides:[]},next=read(added),picked=select(next,{kind:'Selection',start:50,end:51},10);
  assert.equal(calls,3);assert.equal(next[0],p[0]);assert.equal(next[2],p[1]);assert.equal(picked[0],s[0]);assert.equal(picked[2],s[1]);
  assert.deepEqual(next,projectViewportEvidence(added));assert.deepEqual(picked,selectViewportEvidence(next,{kind:'Selection',start:50,end:51},10));
  const removed=read({...base,tracks:[gene,measured]});const selected=select(removed,null,10);assert.equal(calls,3);assert.equal(selected[0],s[1]);assert.equal(selected[1],s[0]);
  read(added);assert.equal(calls,4,'removed scientific track must be projected anew on return');
  select([],null,10);const afterEmpty=select(p,null,10);assert.notEqual(afterEmpty[0],s[0],'selection retention excludes removed projections');
});

test('duplicates/order, relevant guide filters, exact maximum values and immutable metadata preserve oracle semantics',()=>{
  const a={id:'same',kind:'custom',features:features.slice(0,4)},b={id:'same',kind:'custom',sourceVersion:'other',features:features.slice(4,8)};
  const guide={id:'guide',kind:'custom',presentation:'guide-binding-sites',runId:'r',features:[{id:'g1',sourceRecordId:'one',start:1,end:5},{id:'g2',sourceRecordId:'two',start:6,end:10}]};
  let calls=0;const read=createViewportEvidenceReader(input=>{calls++;return projectViewportEvidence(input);});
  const base={tracks:[a,b,a,guide],overlays:{},min:0,max:30,limit:2};
  const p=read(base);assert.equal(calls,3);assert.equal(p[0],p[2]);assert.notEqual(p[0],p[1]);assert.deepEqual(p,projectViewportEvidence(base));
  assert.equal(read({...base,displayedGuides:null}),p);assert.equal(read({...base,displayedGuides:[]}),p);assert.equal(calls,3);
  const unrelated=read({...base,displayedGuides:[{runId:'other',g:{id:'one'}}]});assert.equal(unrelated,p);assert.equal(calls,3);
  const input={...base,displayedGuides:[{runId:'r',g:{id:'one'}}]},suppressed=read(input);assert.equal(calls,4);assert.equal(suppressed[0],p[0]);assert.notEqual(suppressed[3],p[3]);assert.deepEqual(suppressed,projectViewportEvidence(input));
  assert.equal(read({...input,displayedGuides:[{runId:'r',g:{id:'one'}},{runId:'r',g:{id:'one'}}]}),suppressed);
  const changedRun={...input,displayedGuides:[{runId:'other',g:{id:'one'}}]},restored=read(changedRun);
  assert.equal(calls,5);assert.equal(restored[0],p[0]);assert.deepEqual(restored,projectViewportEvidence(changedRun));
  for(const maximum of [undefined,0,7,undefined]){
    const changed={...input,maxima:new Map([['same',maximum],['guide',1]])},result=read(changed);assert.deepEqual(result,projectViewportEvidence(changed));assert.equal(result[0].maximum,maximum);
  }
  for(const patch of [{sourceVersion:'next'},{scaleLock:[-3,8]},{features:[...a.features].reverse()}]){
    const changed={...base,tracks:[{...a,...patch},b,a,guide]},result=read(changed);assert.deepEqual(result,projectViewportEvidence(changed));assert.notEqual(result[0],result[2]);
  }
  const only=read({...base,excludeGenes:true,overlays:{same:false}});assert.equal(only.length,1);assert.equal(only[0].track,guide);
  const prior=calls;read(base);assert.equal(calls,prior+2,'both hidden same-ID objects were discarded');
});

test('selection exact injection and deselection remain correct across reordered partial projection reuse',()=>{
  const tracks=[{id:'a',kind:'custom',features},{id:'b',kind:'custom',features:features.slice(20)}],read=createViewportEvidenceReader(),select=createEvidenceSelectionReader();
  const input={tracks,overlays:{},min:0,max:300,limit:3},p=read(input);
  const first=select(p,null,3),selected=features[50],reordered=read({...input,tracks:[tracks[1],tracks[0]]});
  const injected=select(reordered,selected,3,{fullOverflow:true});assert.deepEqual(injected,selectViewportEvidence(reordered,selected,3,{fullOverflow:true}));
  const back=select(p,null,3);assert.deepEqual(back,first);assert.notEqual(back[0],injected[1]);
  const same=select([...p],null,3);assert.equal(same,back);
  assert.notEqual(select(p,null,4),same);assert.notEqual(createEvidenceSelectionReader()(p,null,3)[0],same[0]);
});

test('effective unmatched selection skips actual oracle reconstruction and evicts disappeared projections',()=>{
 const a={track:{id:'a',sourceVersion:'one'},visible:[{id:'a',name:'Alpha',start:1,end:2}],projected:[],signal:false,maximum:1};
 const b={track:{id:'b'},visible:[],projected:[],signal:false,maximum:0};
 let calls=0;const read=createEvidenceSelectionReader((...args)=>{calls++;return selectViewportEvidence(...args);});
 const first=read([a,b],null,2);assert.equal(calls,2);
 for(let start=0;start<50;start++)assert.equal(read([a,b],{kind:'Selection',name:'Selected sequence',start,end:start+1},2),first);
 assert.equal(calls,2,'Native ranges with no effective record match do not rebuild either selected track');
 const picked=read([a,b],{id:'a'},2);assert.equal(calls,3);assert.equal(picked[1],first[1]);
 assert.equal(read([a,b],{id:'a',name:'Changed irrelevant label',start:999},2),picked);assert.equal(calls,3);
 read([b,a],{id:'a'},2);assert.equal(calls,3,'Reordering retained projections does not reconstruct matching outputs');
 read([b],null,2);assert.equal(calls,3);const back=read([a,b],null,2);assert.equal(calls,4);assert.notEqual(back[0],first[0]);
 read([a,b],null,3);assert.equal(calls,6,'Limit changes reconstruct both outputs');
 read([a,b],null,3,{fullOverflow:true});assert.equal(calls,8,'Overflow mode changes reconstruct both outputs');
 read([],null,3);read([a,b],null,3);assert.equal(calls,10,'Empty projection releases both matching indexes');
 const separate=createEvidenceSelectionReader((...args)=>{calls++;return selectViewportEvidence(...args);});separate([a,b],null,3);assert.equal(calls,12,'No cross-reader index/output retention');
});

test('indexed effective selection remains oracle-equivalent for strict IDs, fallback keys, duplicates and fragments',()=>{
 const sharedId={},sharedName={},sharedStart={};
 const records=[
  {id:'dup',name:'first',start:1,end:2},{id:'dup',name:'second',start:2,end:3},
  {name:'fallback',start:4,end:5},{id:'other',name:'fallback',start:4,end:6},
  {id:0,name:'zero',start:0,end:1},{id:false,name:'zero',start:-0,end:2},
  {id:NaN,name:'nan-id',start:7,end:8},{id:'n',name:NaN,start:8,end:9},
  {id:'s',name:'nan-start',start:NaN,end:10},{end:11},
  {id:'fragment',name:'fragment',recordStart:12,start:99,end:100},
  {id:sharedId,name:sharedName,start:sharedStart,end:13},
  {id:'named',name:'fallback',start:4,end:7},
 ];
 const selections=[null,undefined,false,{},...records.map(record=>({...record})),
  {id:'absent',name:'fallback',start:4},{id:'other',name:'fallback',start:4},
  {id:'different',name:'first',start:1},{name:'first',start:1},
  {id:0,name:'zero',start:0},{id:NaN,name:'nan-id',start:7},
  {name:NaN,start:8},{name:'nan-start',start:NaN},
  {id:'absent'},{id:sharedId},{name:sharedName,start:sharedStart},
  {name:'fragment',start:12},{name:'fragment',recordStart:12,start:101},
 ];
 for(const projected of [records,records.slice(0,2),records.slice(2).reverse(),[]]){
  const item={track:{id:'pathological',sourceVersion:'v1',custom:{retained:true}},visible:records,projected,signal:false,maximum:NaN};
  const before=structuredClone(item),read=createEvidenceSelectionReader();
  for(const fullOverflow of [false,true])for(const limit of [0,1,3,20])for(const selected of [...selections,...selections].reverse()){
   const actual=read([item],selected,limit,{fullOverflow}),expected=selectViewportEvidence([item],selected,limit,{fullOverflow});
   assert.deepEqual(actual,expected);
   for(const key of ['features','overflow'])for(let i=0;i<expected[0][key].length;i++)assert.equal(actual[0][key][i],expected[0][key][i],'Exact original record identity/order, not just equal IDs');
  }
  assert.deepEqual(item,before,'Indexing does not alter immutable metadata, fragments or record arrays');
 }
});

test('nontransitive ID fallback retains first exact match and separately checks projected injection',()=>{
 const idless={name:'shared',start:4,end:5},a={id:'a',name:'shared',start:4,end:6},b={id:'b',name:'shared',start:4,end:7};
 const cases=[
  // selected matches both by fallback, but a and b have unequal truthy IDs:
  // the exact visible a must be injected even though b already matches selected.
  {visible:[a],projected:[b],selected:{name:'shared',start:4},first:a},
  // An earlier ID-less fallback outranks the later exact truthy-ID match.
  {visible:[idless,a],projected:[],selected:{id:'a',name:'shared',start:4},first:idless},
  // Exact visible a need not be injected when projected ID-less matches a;
  // the original projected record, not a, must remain the displayed identity.
  {visible:[a],projected:[idless,b],selected:{id:'a',name:'shared',start:4},first:idless},
 ];
 for(const entry of cases){
  const item={track:{id:'nontransitive'},visible:entry.visible,projected:entry.projected,signal:false,maximum:1},read=createEvidenceSelectionReader();
  for(const fullOverflow of [false,true])for(const selected of [entry.selected,{...entry.selected},null,entry.selected]){
   const actual=read([item],selected,1,{fullOverflow});assert.deepEqual(actual,selectViewportEvidence([item],selected,1,{fullOverflow}));
   if(selected)assert.equal(actual[0].features[0],entry.first);
  }
 }
});

test('new projection/source identities invalidate indexes even for identical matching keys',()=>{
 const record={id:'same',name:'same',start:2,end:4},base={track:{id:'a',domain:'project',sourceVersion:'one'},visible:[record],projected:[record],signal:false,maximum:0};
 let calls=0;const read=createEvidenceSelectionReader((...args)=>{calls++;return selectViewportEvidence(...args);});
 let projection=[base],output=read(projection,{id:'same'},1);assert.equal(calls,1);
 for(const patch of [
  {track:{...base.track,domain:'reference',sourceVersion:'two'}},
  {visible:[{...record}],projected:[{...record}]},
  {maximum:7},{signal:true},{track:{...base.track,scaleLock:[-2,5]}},
 ]){
  const next=[{...base,...patch}],actual=read(next,{id:'same'},1);
  assert.deepEqual(actual,selectViewportEvidence(next,{id:'same'},1));assert.notEqual(actual,output);assert.notEqual(actual[0],output[0]);
  assert.equal(calls,2);projection=[base];output=read(projection,{id:'same'},1);calls=1;
 }
});
