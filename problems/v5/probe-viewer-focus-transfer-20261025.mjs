import {chromium} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const css=await readFile(new URL('../../src/v4.css',import.meta.url),'utf8'),rules=css.split('\n').filter(line=>line.includes('viewer-keyboard-hint')).join('\n');
const browser=await chromium.launch({headless:true});
try{
 const observations=[];
 for(const mode of ['current-focus-visible','exclude-controls','owned-keyboard-cue']){
  const page=await browser.newPage({viewport:{width:390,height:520}});
  const selector=mode==='exclude-controls'?'.scene:focus-within:not(:has(:is(button,a[href],summary):focus:not(.viewer-keyboard-hint *)))>.viewer-keyboard-hint':mode==='owned-keyboard-cue'?'.scene[data-viewer-keyboard-cue="true"]:focus-within>.viewer-keyboard-hint':'.scene:focus-visible>.viewer-keyboard-hint';
  const shared=rules.split('\n').filter(line=>!line.includes('{display:block}')).join('\n');
  await page.setContent(`<style>${shared} ${selector},.viewer-keyboard-hint:focus-within{display:block} .scene{position:relative;width:360px;height:300px}.atlas-chromosome-label{position:absolute;bottom:24px;left:110px;z-index:1}</style><button id="before">Before</button><div class="scene" tabindex="0"><p class="viewer-keyboard-hint">Viewer focused: arrows navigate <button id="reset">Reset navigation view</button></p><button class="atlas-chromosome-label">Select chr17</button></div>`);
  await page.evaluate(mode=>{window.activations=0;const scene=document.querySelector('.scene');document.querySelector('.atlas-chromosome-label').onclick=()=>window.activations++;if(mode==='owned-keyboard-cue'){
   scene.addEventListener('focusin',event=>{if(event.target===scene&&scene.matches(':focus-visible'))scene.setAttribute('data-viewer-keyboard-cue','true');});
   scene.addEventListener('focusout',event=>{if(!scene.contains(event.relatedTarget))scene.removeAttribute('data-viewer-keyboard-cue');});
   scene.addEventListener('pointerdown',event=>{if(!event.target.closest('.viewer-keyboard-hint'))scene.removeAttribute('data-viewer-keyboard-cue');},true);
  }},mode);
  const read=()=>page.evaluate(()=>({active:document.activeElement?.id||document.activeElement?.className,sceneVisible:document.querySelector('.scene').matches(':focus-visible'),display:getComputedStyle(document.querySelector('.viewer-keyboard-hint')).display,cue:document.querySelector('.scene').getAttribute('data-viewer-keyboard-cue'),activations:window.activations}));
  await page.locator('#before').focus();await page.keyboard.press('Tab');const viewer=await read();await page.locator('#reset').focus();const reset=await read();
  await page.locator('#before').click();await page.locator('.atlas-chromosome-label').click({timeout:1500});const pointer=await read();observations.push({mode,viewer,reset,pointer});await page.close();
 }
 process.stdout.write(JSON.stringify(observations,null,2));
}finally{await browser.close();}
