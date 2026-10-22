import {test,expect} from '@playwright/test';
import {createHash} from 'node:crypto';

test('native full-value textarea unfocused selection reveal and caret hit-test capability',async({page,browserName},testInfo)=>{
 const text='ACGT'.repeat(25000),errors=[],network=[];let errorOverflow=0,networkOverflow=0;
 page.on('pageerror',error=>{if(errors.length<32)errors.push(error.message.slice(0,512));else errorOverflow++;});
 await page.route('**/*',route=>{if(network.length<32)network.push(route.request().url().slice(0,512));else networkOverflow++;return route.abort();});
 await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body><button id="outside">Keep focus outside native editor</button><label>100000 synthetic DNA bases<textarea id="native" aria-label="Synthetic full native DNA" spellcheck="false" style="display:block;width:1000px;height:60px;font:13px/1.5 monospace;letter-spacing:2px;padding:5px;overflow-wrap:anywhere">${text}</textarea></label></body></html>`);
 await page.evaluate(()=>{
  const input=document.getElementById('native'),evidence={events:[],dropped:0};window.viewportEvidence=evidence;
  for(const type of ['keydown','beforeinput','input','select'])input.addEventListener(type,event=>{
   if(evidence.events.length>=32){evidence.dropped++;return;}
   evidence.events.push({type,trusted:event.isTrusted,inputType:event.inputType??null,key:event.key??null,time:performance.now(),start:input.selectionStart,end:input.selectionEnd,length:input.value.length});
  });
 });
 const input=page.getByRole('textbox',{name:'Synthetic full native DNA'}),snapshots=[];
 async function observe(label){
  const snapshot=await page.evaluate(name=>{
   const input=document.getElementById('native'),rect=input.getBoundingClientRect(),point={x:rect.left+rect.width/2,y:rect.top+rect.height/2};
   let caret={status:'unavailable',api:typeof document.caretPositionFromPoint};
   if(typeof document.caretPositionFromPoint==='function'){
    try{
     const position=document.caretPositionFromPoint(point.x,point.y),bounds=position?.getClientRect?.();
     caret={status:position?'observed':'null',nodeName:position?.offsetNode?.nodeName??null,nodeIsTextarea:position?.offsetNode===input,offset:position?.offset??null,rect:bounds?{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height}:null};
    }catch{caret={status:'api-error'};}
   }
   return {label:name,time:performance.now(),activeElementId:document.activeElement?.id??null,start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,length:input.value.length,scrollTop:input.scrollTop,scrollLeft:input.scrollLeft,scrollHeight:input.scrollHeight,scrollWidth:input.scrollWidth,clientHeight:input.clientHeight,clientWidth:input.clientWidth,point,caret,events:window.viewportEvidence.events.slice(),dropped:window.viewportEvidence.dropped};
  },label);
  snapshots.push(snapshot);
  await testInfo.attach(label,{body:JSON.stringify(snapshot,null,2),contentType:'application/json'});
  return snapshot;
 }
 await input.click();await page.keyboard.press('Control+End');
 const nativeEnd=await observe('trusted-native-end');
 expect(nativeEnd.start).toBe(100000);expect(nativeEnd.end).toBe(100000);expect(nativeEnd.scrollTop).toBeGreaterThan(0);
 expect(nativeEnd.events.some(event=>event.type==='keydown'&&event.key==='End'&&event.trusted)).toBe(true);
 await page.getByRole('button',{name:'Keep focus outside native editor'}).click();
 const before=await observe('unfocused-before-selection');expect(before.activeElementId).toBe('outside');
 await input.evaluate(node=>node.setSelectionRange(0,0));
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const after=await observe('unfocused-after-selection-two-raf');
 expect(after.activeElementId).toBe('outside');expect(after.start).toBe(0);expect(after.end).toBe(0);expect(after.length).toBe(100000);
 expect(after.events.filter(event=>event.type==='input'||event.type==='beforeinput')).toEqual([]);expect(after.dropped).toBe(0);
 expect(await input.inputValue()).toBe(text);expect(errors).toEqual([]);expect(network).toEqual([]);expect(errorOverflow).toBe(0);expect(networkOverflow).toBe(0);
 const result={schema:'biolens-textarea-viewport-probe/1',diagnosticOnly:true,acceptance:false,browserName,textLength:text.length,textSHA256:createHash('sha256').update(text).digest('hex'),snapshots,observation:{unfocusedSelectionScrollDelta:after.scrollTop-before.scrollTop,nativeCaretProbeStatus:after.caret.status,nativeCaretNodeIsTextarea:after.caret.nodeIsTextarea??null},errors,network,errorOverflow,networkOverflow};
 const encoded=JSON.stringify(result,null,2);expect(Buffer.byteLength(encoded)).toBeLessThan(128*1024);
 await testInfo.attach('native-textarea-viewport-probe',{body:encoded,contentType:'application/json'});
});
