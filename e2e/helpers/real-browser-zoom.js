import {chromium,expect} from '@playwright/test';
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

// Test-only, own fresh profile. No user profile, content script, host permission,
// network recipient, CSS zoom, device metrics or page-scale emulation.
// https://playwright.dev/docs/chrome-extensions
// https://developer.chrome.com/docs/extensions/reference/api/tabs#method-setZoom
export async function realBrowserZoomContext(testInfo){
 const parent=testInfo.outputPath('real-browser-zoom');await mkdir(parent,{recursive:true});
 const progress={stage:'prepare-profile',ordinal:0,steps:[]};
 const mark=async(stage,detail)=>{progress.stage=stage;progress.ordinal++;if(progress.steps.length<128)progress.steps.push({stage,detail});await writeFile(testInfo.outputPath('real-browser-zoom-progress.json'),JSON.stringify(progress));};
 await mark('prepare-profile');
 const directory=await mkdtemp(path.join(parent,'owned-')),extension=path.join(directory,'extension');await mkdir(extension);
 await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'BioLens isolated browser zoom test',version:'1.0',background:{service_worker:'background.js'}}));
 await writeFile(path.join(extension,'background.js'),'chrome.runtime.onInstalled.addListener(() => {});\n');
 const gpu=process.env.BIOLENS_NATIVE_GPU?['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-webgl']:['--use-angle=swiftshader','--enable-unsafe-swiftshader'];
 await mark('launch-persistent-context:before');
 const context=await chromium.launchPersistentContext(path.join(directory,'profile'),{channel:'chromium',headless:true,viewport:null,args:[...gpu,'--window-size=1440,1000',`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
 context.setDefaultTimeout(20_000);
 await mark('launch-persistent-context:after',{actionTimeout:20000});await mark('extension-serviceworker:before');
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 await mark('extension-serviceworker:after');
 const page=context.pages()[0]||await context.newPage();
 const zoom=async()=>{await mark('getZoom-query-settings:before');const value=await worker.evaluate(async()=>{const tabs=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(tabs.length!==1)throw Error('Expected own one active test tab');return {factor:await chrome.tabs.getZoom(tabs[0].id),settings:await chrome.tabs.getZoomSettings(tabs[0].id)};});await mark('getZoom-query-settings:after',{factor:value.factor,mode:value.settings.mode,scope:value.settings.scope});return value;};
 const set200=async()=>{
  await mark('bringToFront:before');await page.bringToFront();await mark('setZoomSettings-reset:before');await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});await chrome.tabs.setZoomSettings(tab.id,{mode:'automatic',scope:'per-tab'});await chrome.tabs.setZoom(tab.id,1);});await mark('setZoomSettings-reset:after');
  const steps=[];let method='native-keyboard';
  // Chrome accelerators may not be routed by a headless platform. Trust getZoom,
  // not simulated key delivery, DPR alone or a guessed CSS viewport ratio.
  for(let step=0;step<6;step++){await mark('native-zoom-key:before',{step});await page.keyboard.press('Control+Equal');await mark('native-zoom-key:after',{step});const state=await zoom();steps.push(state.factor);if(state.factor>=2)break;if(step===1&&steps.every(value=>value===1))break;}
  if((await zoom()).factor!==2){method='chrome.tabs.setZoom';await mark('setZoom200:before');await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});await chrome.tabs.setZoom(tab.id,2);});await mark('setZoom200:after');}
  await expect.poll(async()=>(await zoom()).factor).toBe(2);const state=await zoom();expect(state.settings.mode).toBe('automatic');expect(state.settings.scope).toBe('per-tab');
  await mark('zoom200-confirmed',{method,factor:state.factor});return {method,steps,...state,geometry:await page.evaluate(()=>({innerWidth,innerHeight,outerWidth,outerHeight,devicePixelRatio,visualScale:visualViewport?.scale,rootZoom:getComputedStyle(document.documentElement).zoom,bodyZoom:getComputedStyle(document.body).zoom}))};
 };
 return {context,page,zoom,set200,mark,progress};
}
