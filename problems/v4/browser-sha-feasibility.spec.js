import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
const manifestPath=process.env.BIOLENS_SHA_MANIFEST;
if(!manifestPath)throw Error('BIOLENS_SHA_MANIFEST must identify the prepared temporary diagnostic bundle.');
const manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));
for(const file of Object.values(manifest.files))expect(createHash('sha256').update(await fs.readFile(file.path)).digest('hex')).toBe(file.sha256);
for(const scenario of ['single','queued','reverse-queued'])for(const first of ['noble','wasm'])for(let replicate=0;replicate<2;replicate++)test(`${scenario} first=${first} replicate=${replicate}`,async({page,browser},testInfo)=>{
 const external=[],pageErrors=[];let result=null;
 page.on('pageerror',error=>pageErrors.push(String(error.message).slice(0,500)));
 await page.route('**/*',route=>{if(route.request().url()==='http://localhost/sha-feasibility')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Local synthetic SHA codec diagnostic</title>'});external.push(route.request().url());return route.abort();});
 try{
  await page.goto('http://localhost/sha-feasibility');
  await page.addScriptTag({path:manifest.files['candidate.js'].path});await page.addScriptTag({path:manifest.files['diagnostic.js'].path});
  result=await page.evaluate(args=>window.runShaFeasibility(args),{scenario,first,warmup:20,samples:100});
  expect(result.complete).toBe(true);expect(result.errors).toEqual([]);expect(result.series).toHaveLength(240);expect(result.validation.unicodeCases).toBe(132);expect(external).toEqual([]);expect(pageErrors).toEqual([]);
 }finally{
  if(!result)try{result=await page.evaluate(()=>window.__shaReport||null);}catch{}
  let browserVersion;try{const session=await page.context().newCDPSession(page);try{browserVersion=await session.send('Browser.getVersion');}finally{await session.detach();}}catch{browserVersion={version:browser.version()};}
  await testInfo.attach('browser-sha-feasibility',{contentType:'application/json',body:JSON.stringify({manifest,scenario,first,replicate,browserVersion,external,pageErrors,result,complete:result?.complete===true&&pageErrors.length===0&&external.length===0})});
 }
});
