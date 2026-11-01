import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

// Controlled lifetime ports, exact production caption+gate binder and real two
// ReactDOM roots. Source ownership/accounting is verified separately by native
// producer tests; this does not manufacture scientific admission.
test('caption DOM owns visual loan and action subscription until its separate root commits replacement',async({page},testInfo)=>{
 const source=await readFile(new URL('../../src/SceneTranscriptRenderers.jsx',import.meta.url),'utf8'),actual=source.slice(source.indexOf('function observeTranscriptClick'),source.indexOf('export function TranscriptInstances'));
 const entry=`import React,{useRef,useMemo,useLayoutEffect} from 'react';import {createRoot} from 'react-dom/client';
 import {useAutomaticDOMGate} from './src/use-automatic-dom-gate.js';import {automaticGateCurrent,bindAutomaticSceneGate} from './shared/automatic-scene-gate.js';import {secondaryPointerActivation,framingActivation} from './shared/platform-shortcuts.js';
 let separateRoot=createRoot(document.getElementById('caption'));window.holdCaptionDOM=false;
 function Html({children}){useLayoutEffect(()=>{window.flushCaptionDOM=()=>separateRoot.render(children);if(!window.holdCaptionDOM)window.flushCaptionDOM();},[children]);return null;}
 ${actual}
 function action(){let current=true;const listeners=new Set();return {isCurrent:()=>current,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},retire(){current=false;for(const listener of listeners)listener();}};}
 function visual(){let canvas=true,valid=true,holds=0;const listeners=new Set(),notify=()=>{for(const listener of listeners)listener();};const gate={isCurrent:()=>valid&&(canvas||holds>0),subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},captureDOM(){if(!gate.isCurrent())return null;holds++;let released=false;return {isCurrent:()=>!released&&valid,subscribe:gate.subscribe,release(){if(released)return;released=true;holds--;notify();}};},ackCanvas(){canvas=false;notify();},revoke(){valid=false;notify();},holds:()=>holds};return gate;}
 const actionA=action(),actionB=action(),visualA=visual(),visualB=visual(),root=createRoot(document.getElementById('root'));window.captionCalls=[];
 const render=(id,gate,visualGate)=>root.render(<TranscriptNameLabel gene={{id,name:'Transcript name'}} label={{text:'Transcript name',start:0,end:20}} gate={gate} visualGate={visualGate} center={10} span={20} onSelect={model=>window.captionCalls.push(model.id)}/>);
 render('original-A',actionA,visualA);
 window.replaceCanvasCaption=()=>{window.holdCaptionDOM=true;actionA.retire();render('replacement-A',actionB,visualB);};
 window.ackOldCanvas=()=>visualA.ackCanvas();window.captionHolds=()=>({old:visualA.holds(),next:visualB.holds()});window.revokeCurrentCaption=()=>visualB.revoke();window.unmountCaption=()=>{root.unmount();separateRoot.unmount();};`;
 const result=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser'});await page.setContent('<div id="root"></div><div id="caption"></div>');await page.addScriptTag({content:result.outputFiles[0].text});
 const button=page.getByRole('button',{name:'Transcript name',exact:true});await expect(button).toBeVisible();await expect(button).toBeEnabled();
 await page.evaluate(()=>window.replaceCanvasCaption());await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.evaluate(()=>window.ackOldCanvas());
 const held=await page.evaluate(()=>window.captionHolds());await testInfo.attach('separate-root-caption-held',{body:JSON.stringify(held),contentType:'application/json'});
 await expect(button).toBeVisible();await expect(button).toBeDisabled();await expect(button).toHaveAttribute('aria-disabled','true');expect(await page.evaluate(()=>window.captionCalls)).toEqual([]);
 await page.evaluate(()=>window.flushCaptionDOM());await expect(button).toBeVisible();await expect(button).toBeEnabled();await button.click();expect(await page.evaluate(()=>window.captionCalls)).toEqual(['replacement-A']);expect(await page.evaluate(()=>window.captionHolds())).toEqual({old:0,next:1});
 await page.evaluate(()=>window.revokeCurrentCaption());await expect(button).toBeHidden();await page.evaluate(()=>window.unmountCaption());expect(await page.evaluate(()=>window.captionHolds())).toEqual({old:0,next:0});
});
