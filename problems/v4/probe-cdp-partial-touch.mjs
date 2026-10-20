import {chromium} from '@playwright/test';

// Diagnostic only: no app, network, server, workspace or production mutations.
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:800,height:600}});
 await page.setContent('<div id="surface" style="position:absolute;left:100px;top:100px;width:500px;height:400px;touch-action:none"></div>');
 await page.evaluate(()=>{
  window.observed=[];
  for(const type of ['pointerdown','pointerup','pointercancel','mouseup','touchstart','touchend'])window.addEventListener(type,event=>{
   window.observed.push({type,id:event.pointerId??null,primary:event.isPrimary??null,trusted:event.isTrusted,buttons:event.buttons??null,touchMouse:event.sourceCapabilities?.firesTouchEvents??null,touches:event.touches?[...event.touches].map(point=>point.identifier):null,changed:event.changedTouches?[...event.changedTouches].map(point=>point.identifier):null});
   if(type==='pointerdown')event.target.setPointerCapture(event.pointerId);
  },true);
 });
 const session=await page.context().newCDPSession(page);
 const contact=(id,x=300,y=300)=>({id,x,y,radiusX:1,radiusY:1,force:1});
 for(const ended of [1,2]){
  await page.evaluate(()=>{window.observed=[];});
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[contact(1)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[contact(1),contact(2,330)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[contact(1),contact(2,90,90)]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[ended===1?contact(1):contact(2,90,90)]});
  console.log(JSON.stringify({phase:'partial-end',suppliedId:ended,events:await page.evaluate(()=>window.observed)}));
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  console.log(JSON.stringify({phase:'all-ended',suppliedId:ended,events:await page.evaluate(()=>window.observed)}));
 }
 await session.detach();
}finally{await browser.close();}
