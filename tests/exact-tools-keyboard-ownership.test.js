import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Actual production handler body with event targets mocked. This is an event
// regression, not a mounted React or native-browser activation test.
const source=(await readFile(new URL('../src/ExactTools.jsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
const start=source.indexOf('return <section ref={formRef} className="exact-tools"');
const keyStart=source.indexOf('onKeyDown={event => {',start)+'onKeyDown={event => {'.length;
const end=source.indexOf('  }} tabIndex={0}>',keyStart);
assert.ok(start>=0&&end>keyStart);
const body=source.slice(keyStart,end);
function handlerFixture(mode='pin',strand='+'){
  const calls=[];
  const handler=Function('mode','boundary','strand','state','changeBoundary','place',`return event=>{${body}}`)(mode,3,strand,{sequence:'ACGTACGTACGTACGT'},value=>calls.push(['boundary',value]),()=>calls.push(['place']));
  return {calls,handler};
}
const section={};
function event(key,target=section){return {key,target,currentTarget:section,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};}
test('Close, Place pin and numeric/text descendants keep Enter/arrows without local pin side effects',()=>{
  for(const target of [{tagName:'BUTTON',label:'Close exact tools'},{tagName:'BUTTON',label:'Place pin'},{tagName:'INPUT',type:'number'},{tagName:'TEXTAREA'},{tagName:'SVG',parent:'button'}])for(const key of ['Enter','ArrowLeft','ArrowRight','PageUp','PageDown']){
    const fixture=handlerFixture(),keyEvent=event(key,target);fixture.handler(keyEvent);assert.deepEqual(fixture.calls,[],`${target.tagName}/${key}`);assert.equal(keyEvent.defaultPrevented,false);
  }
});
test('focused exact-tools section retains pin Enter, oriented arrows and clamped page movement',()=>{
  for(const [key,strand,expected] of [['Enter','+',['place']],['ArrowRight','+',['boundary',4]],['ArrowLeft','+',['boundary',2]],['ArrowRight','-',['boundary',2]],['PageUp','+',['boundary',0]],['PageDown','+',['boundary',13]]]){
    const fixture=handlerFixture('pin',strand),keyEvent=event(key);fixture.handler(keyEvent);assert.deepEqual(fixture.calls,[expected]);assert.equal(keyEvent.defaultPrevented,true);
  }
  const fixture=handlerFixture('text'),keyEvent=event('Enter');fixture.handler(keyEvent);assert.deepEqual(fixture.calls,[]);assert.equal(keyEvent.defaultPrevented,false);
});
test('production section remains focusable and Close/Place retain native button click handlers',()=>{
  const sectionSource=source.slice(start);
  assert.match(sectionSource,/tabIndex=\{0\}/);assert.match(sectionSource,/aria-label="Close exact tools" onClick=\{onClose\}/);assert.match(sectionSource,/onClick=\{place\}>Place pin/);
});

test('modified, composing and already-owned focused-section keys never move or place a pin',()=>{
  for(const strand of ['+','-'])for(const key of ['Enter','ArrowLeft','ArrowRight','PageUp','PageDown']){
    for(const patch of [{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{isComposing:true},{keyCode:229},{nativeEvent:{isComposing:true}},{nativeEvent:{keyCode:229}},{defaultPrevented:true}]){
      const fixture=handlerFixture('pin',strand),keyEvent=Object.assign(event(key),patch);
      let consumed=0;keyEvent.preventDefault=()=>{consumed++;keyEvent.defaultPrevented=true;};
      fixture.handler(keyEvent);assert.deepEqual(fixture.calls,[],`${strand}/${key}/${JSON.stringify(patch)}`);assert.equal(consumed,0);
    }
  }
});
