import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';

test('actual ReactDOM separate-root caption activates after committed gate enables native button',async({page},testInfo)=>{
 const source=await readFile(new URL('../../src/SceneTranscriptRenderers.jsx',import.meta.url),'utf8');
 const actual=source.slice(source.indexOf('function observeTranscriptClick'),source.indexOf('export function TranscriptInstances'));
 const entry=`import React,{useRef,useMemo,useLayoutEffect} from 'react';
 import {createRoot} from 'react-dom/client';
 import {useAutomaticDOMGate} from './src/use-automatic-dom-gate.js';
 import {automaticGateCurrent,bindAutomaticSceneGate} from './shared/automatic-scene-gate.js';
 import {secondaryPointerActivation,framingActivation} from './shared/platform-shortcuts.js';
 const Html=({children})=><div>{children}</div>;
 ${actual}
 let current=false;const listeners=new Set(),gate={isCurrent:()=>current,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}},visualGate={isCurrent:()=>true,subscribe:()=>()=>{}};
 window.captionCalls=[];
 function App(){useLayoutEffect(()=>{current=true;for(const listener of listeners)listener();},[]);return <TranscriptNameLabel gene={{id:'exact-source-model',name:'Transcript name'}} label={{text:'Transcript name',start:0,end:20}} gate={gate} visualGate={visualGate} center={10} span={20} onSelect={model=>window.captionCalls.push(model.id)}/>;}
 createRoot(document.getElementById('root')).render(<App/>);
 window.retireCaption=()=>{current=false;for(const listener of listeners)listener();};`;
 const result=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},bundle:true,write:false,format:'iife',platform:'browser'});
 await page.setContent('<div id="root"></div>');await page.addScriptTag({content:result.outputFiles[0].text});
 const button=page.getByRole('button',{name:'Transcript name',exact:true});await expect(button).toBeEnabled();
 const before=await button.evaluate(node=>{const key=Object.getOwnPropertyNames(node).find(key=>key.startsWith('__reactProps$'));return {nativeDisabled:node.disabled,reactDisabled:key?node[key].disabled:null,ariaDisabled:node.getAttribute('aria-disabled')};});
 await testInfo.attach('actual-reactdom-disabled-ownership',{body:JSON.stringify(before),contentType:'application/json'});
 await button.click();expect(await page.evaluate(()=>window.captionCalls)).toEqual(['exact-source-model']);
 await page.evaluate(()=>window.retireCaption());await expect(button).toBeDisabled();await expect(button).toHaveAttribute('aria-disabled','true');
 expect(await page.evaluate(()=>window.captionCalls)).toEqual(['exact-source-model']);
});
