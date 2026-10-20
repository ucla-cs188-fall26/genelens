import {test} from 'node:test';
import assert from 'node:assert/strict';
import {followInputTakesControl} from '../shared/follow-input-intent.js';

function target({presentation=false,viewport=false,text=false}={}){
  return {closest(selector){
    if(selector==='[data-follow-command], [data-follow-presentation]')return presentation?{}:null;
    if(selector==='canvas, .track-scroll')return viewport?{}:null;
    return text?{}:null;
  }};
}
test('wheel takes control only on genomic canvas and track surfaces',()=>{
  for(const viewport of [true,false])assert.equal(followInputTakesControl({type:'wheel',target:target({viewport})}),viewport);
  assert.equal(followInputTakesControl({type:'wheel',target:target({viewport:true,presentation:true})}),false);
});
test('focus traversal and presentation shortcuts preserve follow; DNA and camera keys stop it',()=>{
  for(const key of ['Tab','Escape','Shift','Control','Alt','Meta','F3','n','N'])assert.equal(followInputTakesControl({type:'keydown',key,target:target()}),false,key);
  for(const key of ['n','N','A','Backspace','ArrowLeft','Home','f'])assert.equal(followInputTakesControl({type:'keydown',key,target:target({text:true})}),true,key);
  for(const key of ['Home','f','ArrowRight'])assert.equal(followInputTakesControl({type:'keydown',key,target:target()}),true,key);
  for(const modifier of ['ctrlKey','metaKey'])assert.equal(followInputTakesControl({type:'keydown',key:'K',[modifier]:true,target:target()}),false);
});
test('presentation markers preserve follow but ordinary pointer intent still takes control',()=>{
  assert.equal(followInputTakesControl({type:'pointerdown',target:target({presentation:true})}),false);
  assert.equal(followInputTakesControl({type:'pointerdown',target:target({viewport:true})}),true);
  assert.equal(followInputTakesControl({type:'pointerdown',target:target()}),true);
});
