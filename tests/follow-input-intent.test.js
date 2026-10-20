import {test} from 'node:test';
import assert from 'node:assert/strict';
import {followInputTakesControl,bindFollowLocalCommands,followViewPatchTakesControl} from '../shared/follow-input-intent.js';

function target({presentation=false,viewport=false,text=false,control=false}={}){
  return {closest(selector){
    if(selector==='[data-follow-command], [data-follow-presentation]')return presentation?{}:null;
    if(selector==='canvas, .track-scroll')return viewport?{}:null;
    if(selector.startsWith('canvas,'))return viewport?{}:null;
    if(selector.includes('button,a[href]'))return text||control?{}:null;
    if(selector.startsWith('input,textarea,select,'))return text?{}:null;
    return text||control?{}:null;
  }};
}
test('wheel takes control only on genomic canvas and track surfaces',()=>{
  for(const viewport of [true,false])assert.equal(followInputTakesControl({type:'wheel',target:target({viewport})}),viewport);
  assert.equal(followInputTakesControl({type:'wheel',target:target({viewport:true,presentation:true})}),false);
});
test('focus traversal and presentation shortcuts preserve follow; DNA and camera keys stop it',()=>{
  for(const key of ['Tab','Escape','Shift','Control','Alt','Meta','F3','n','N'])assert.equal(followInputTakesControl({type:'keydown',key,target:target()}),false,key);
  for(const key of ['n','N','A','Backspace','ArrowLeft','Home','f'])assert.equal(followInputTakesControl({type:'keydown',key,target:target({text:true})}),true,key);
  for(const key of ['Home','f'])assert.equal(followInputTakesControl({type:'keydown',key,target:target()}),true,key);
  for(const key of ['Enter',' ','ArrowLeft','Home'])assert.equal(followInputTakesControl({type:'keydown',key,target:target({control:true})}),false,key);
  assert.equal(followInputTakesControl({type:'keydown',key:'ArrowRight',target:target({viewport:true})}),true);
  for(const modifier of ['ctrlKey','metaKey'])assert.equal(followInputTakesControl({type:'keydown',key:'K',[modifier]:true,target:target()}),false);
});
test('presentation pointer default preserves follow while genomic gesture ownership is immediate',()=>{
  assert.equal(followInputTakesControl({type:'pointerdown',target:target({presentation:true})}),false);
  assert.equal(followInputTakesControl({type:'pointerdown',target:target({viewport:true})}),true);
  assert.equal(followInputTakesControl({type:'pointerdown',target:target()}),false);
});

test('text input, paste and IME intent stop follow without a conventional keydown',()=>{
  for(const type of ['beforeinput','paste','compositionstart']){
    assert.equal(followInputTakesControl({type,target:target({text:true})}),true,type);
    assert.equal(followInputTakesControl({type,target:target()}),false,type);
  }
});
test('local semantic commands stop before invocation; background commands do not',()=>{
  const calls=[],output=Promise.resolve('done');
  const commands=bindFollowLocalCommands({frame:(...args)=>{calls.push(['frame',...args]);return output;},publish:()=>calls.push(['publish'])},['frame'],()=>calls.push(['stop']));
  assert.equal(commands.frame(12,'+'),output);
  assert.deepEqual(calls,[['stop'],['frame',12,'+']]);
  commands.publish();assert.deepEqual(calls.at(-1),['publish']);assert.equal(calls.filter(([kind])=>kind==='stop').length,1);
});
test('only genomic view patches take local control, never appearance or panel arrangement',()=>{
  for(const key of ['center','span','camera','rotation','sceneLevel','geneView','strand'])assert.equal(followViewPatchTakesControl({[key]:null}),true,key);
  for(const patch of [{theme:'light'},{reducedMotion:true},{pinnedCards:[]},{dockHeight:30,layout:'conventional',dockOpen:true},{}])assert.equal(followViewPatchTakesControl(patch),false);
});
