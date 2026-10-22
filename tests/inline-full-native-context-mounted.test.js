import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedUndoEditor} from './helpers/retained-undo-editor.js';
import {reverseComplement} from '../shared/model.js';

const text=value=>typeof value==='string'?value:Array.isArray(value)?value.map(text).join(''):value?.props?text(value.props.children):'';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function nativeBefore(node,inputType){
 const event=new Event('beforeinput',{cancelable:true});
 Object.defineProperties(event,{inputType:{value:inputType},isComposing:{value:false}});
 node.dispatchEvent(event);return event;
}
const canonical=(start,end,strand,length)=>strand==='-'?{start:length-end,end:length-start}:{start,end};

for(const strand of ['+','-'])test(`${strand}: default actual textarea owns full100kb; native selection50000+ has global displayed offsets`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  assert.equal(f.input().value,strand==='-'?reverseComplement(f.dna):f.dna);
  assert.equal(f.input().value.length,100000);
  const ranges=[];await f.render({onRange:value=>ranges.push(value)});
  f.input().setSelectionRange(50017,50029);
  await act(async()=>f.input().props.onSelect(f.event()));
  assert.deepEqual(ranges.at(-1),canonical(50017,50029,strand,100000));
  assert.equal(f.calls.length,0);
 },{length:100000});
});

for(const strand of ['+','-'])for(const [type,position,removedStart,removedEnd] of [
 ['deleteWordBackward',50070,50053,50070],
 ['deleteWordForward',50053,50053,50070],
 ['deleteSoftLineBackward',50070,50030,50070],
 ['deleteHardLineForward',50053,50053,50091],
])test(`${strand}: actual native ${type} at global50000+ uses observed exact delta, not window origin or guessed word size`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  const target=canonical(position,position,strand,100000);await f.render({range:target});
  const before=f.input().value;assert.equal(before.length,100000);
  f.input().setSelectionRange(position,position);
  const captured=nativeBefore(f.input(),type);assert.equal(captured.defaultPrevented,false);
  const after=before.slice(0,removedStart)+before.slice(removedEnd);
  f.input().value=after;f.input().setSelectionRange(removedStart,removedStart);
  await act(async()=>{f.input().props.onChange(f.event({nativeEvent:{inputType:type}}));await tick();});
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.calls[0].payload.start,canonical(removedStart,removedEnd,strand,100000).start);
  assert.deepEqual(f.calls[0].payload.end,canonical(removedStart,removedEnd,strand,100000).end);
  assert.equal(f.calls[0].payload.sequence,'');
 },{length:100000});
});

for(const strand of ['+','-'])test(`${strand}: modified deletion at true full-sequence edge does not trigger artificial window-edge edit`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  for(const modifier of [{altKey:true},{ctrlKey:true},{metaKey:true}]){
   f.input().setSelectionRange(0,0);const event=f.event({key:'Backspace',...modifier});
   await act(async()=>f.input().props.onKeyDown(event));
   assert.equal(event.defaultPrevented,false);assert.equal(f.calls.length,0);
  }
 },{length:100000});
});

for(const strand of ['+','-'])test(`${strand}: global IME commit retains full value and exact50000 target without duplicate composition echo`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  const position=50050;await f.render({range:canonical(position,position,strand,100000)});
  const before=f.input().value;assert.equal(before.length,100000);
  f.input().setSelectionRange(position,position);
  await act(async()=>f.input().props.onCompositionStart(f.event()));
  const after=before.slice(0,position)+'G'+before.slice(position);
  f.input().value=after;f.input().setSelectionRange(position+1,position+1);
  await act(async()=>f.input().props.onChange(f.event({nativeEvent:{isComposing:true}})));
  assert.equal(f.calls.length,0);
  await act(async()=>{f.input().props.onCompositionEnd(f.event());await tick();});
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].payload.start,canonical(position,position,strand,100000).start);
  assert.equal(f.calls[0].payload.end,f.calls[0].payload.start);assert.equal(f.calls[0].payload.sequence,strand==='-'?'C':'G');
  await act(async()=>f.input().props.onChange(f.event({nativeEvent:{inputType:'insertCompositionText'}})));
  assert.equal(f.calls.length,1);
 },{length:99999});
});

for(const strand of ['+','-'])test(`${strand}: full native value does not authorize off-context paste until original explicit bulk Apply`,async()=>{
 await mountedUndoEditor(strand,async f=>{
  // Keep the original small viewed context near250, choose native global target
  // far outside it. Full DOM value is editing context, not Apply authority.
  f.input().setSelectionRange(50020,50023);
  await act(async()=>f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'TG'}})));
  assert.equal(f.calls.length,0);
  const replacement=[...f.nodes].find(node=>node.props['aria-label']==='Reviewed replacement DNA');assert.ok(replacement);assert.equal(replacement.value,'TG');
  const apply=[...f.nodes].find(node=>node.tagName==='BUTTON'&&text(node.props.children)==='Apply bulk edit');assert.ok(apply);assert.equal(apply.props.disabled,false);
  await act(async()=>{apply.props.onClick();await tick();});
  assert.equal(f.calls.length,1);const expected=canonical(50020,50023,strand,100000);
  assert.equal(f.calls[0].payload.start,expected.start);assert.equal(f.calls[0].payload.end,expected.end);assert.equal(f.calls[0].payload.sequence,strand==='-'?'CA':'TG');
 },{length:100000});
});

test('read-only and literal retired native callbacks cannot mutate full-context replacement owner',async()=>{
 await mountedUndoEditor('+',async f=>{
  const oldPaste=f.input().props.onPaste;
  await f.render({readOnly:true});f.input().setSelectionRange(50010,50011);
  await act(async()=>f.input().props.onPaste(f.event({clipboardData:{getData:()=> 'T'}})));assert.equal(f.calls.length,0);
  await f.render({readOnly:false,recoveryKey:'new-owner'});
  await act(async()=>oldPaste(f.event({clipboardData:{getData:()=> 'T'}})));assert.equal(f.calls.length,0);
 },{length:100000});
});
