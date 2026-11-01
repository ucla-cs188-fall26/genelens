import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

test('actual independent ReactDOM caption keeps its visual borrow through action-only gate replacement',async({page})=>{
 const source=await readFile(new URL('../../src/SceneTranscriptRenderers.jsx',import.meta.url),'utf8');
 const actual=source.slice(source.indexOf('function observeTranscriptClick'),source.indexOf('export function TranscriptInstances'));
 const entry=`import React,{useRef,useMemo,useLayoutEffect} from 'react';
 import {createRoot} from 'react-dom/client';
 import {useAutomaticDOMGate} from './src/use-automatic-dom-gate.js';
 import {automaticGateCurrent,bindAutomaticSceneGate} from './shared/automatic-scene-gate.js';
 import {secondaryPointerActivation,framingActivation} from './shared/platform-shortcuts.js';
 const Html=({children})=><div>{children}</div>;
 ${actual}
 // Renderer-lifecycle instrumentation only; these gates do not claim scientific source authority.
 let sourceCurrent=true,activeSlot=null,captures=0,releases=0,actionCurrent=true;
 const visualListeners=new Set(),actionListeners=new Set();
 const actionGate=()=>({isCurrent:()=>actionCurrent,subscribe:fn=>{actionListeners.add(fn);return()=>actionListeners.delete(fn);}});
 const visualGate={captureDOM(){if(activeSlot||!sourceCurrent)return null;captures++;const slot={};activeSlot=slot;let active=true;return {isCurrent:()=>active&&sourceCurrent,subscribe:fn=>{visualListeners.add(fn);return()=>visualListeners.delete(fn);},release(){if(!active)return;active=false;releases++;if(activeSlot===slot)activeSlot=null;}};}};
 const root=createRoot(document.getElementById('root'));let gate=actionGate();
 const render=()=>root.render(<TranscriptNameLabel gene={{id:'model',name:'Transcript'}} label={{text:'Transcript',start:0,end:20}} gate={gate} visualGate={visualGate} center={10} span={20} onSelect={()=>window.selected++}/>);
 window.selected=0;window.captionBorrowState=()=>({captures,releases,occupied:!!activeSlot});
 window.replaceCaptionAction=()=>{actionCurrent=false;gate=actionGate();render();};
 window.enableCaptionAction=()=>{actionCurrent=true;for(const fn of actionListeners)fn();};
 window.retireCaptionSource=()=>{sourceCurrent=false;for(const fn of visualListeners)fn();};
 window.unmountCaption=()=>root.unmount();render();`;
 const result=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser'});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:result.outputFiles[0].text});
 const button=page.getByRole('button',{name:'Transcript',exact:true});await expect(button).toBeVisible();await expect(button).toBeEnabled();const original=await button.elementHandle();
 expect(await page.evaluate(()=>window.captionBorrowState())).toEqual({captures:1,releases:0,occupied:true});
 await page.evaluate(()=>window.replaceCaptionAction());await expect(button).toBeDisabled();await expect(button).toBeVisible();
 expect(await button.evaluate((node,old)=>node===old,original)).toBe(true);
 expect(await page.evaluate(()=>window.captionBorrowState())).toEqual({captures:1,releases:0,occupied:true});
 await page.evaluate(()=>window.enableCaptionAction());await expect(button).toBeEnabled();await button.click();expect(await page.evaluate(()=>window.selected)).toBe(1);
 await page.evaluate(()=>window.retireCaptionSource());await expect(button).toBeHidden();
 await page.evaluate(()=>window.unmountCaption());expect(await page.evaluate(()=>window.captionBorrowState())).toEqual({captures:1,releases:1,occupied:false});await original.dispose();
});
