import {expect} from '@playwright/test';

export async function installFileTextDelay(page){
 await page.addInitScript(()=>{
  const original=File.prototype.text,held=new Map(),records=[];
  window.__biolensFileTextDelay={records,hold(name){if(held.has(name))throw Error('Filename already held');let release;const promise=new Promise(resolve=>{release=resolve;});held.set(name,{promise,release});},release(name){const gate=held.get(name);if(!gate)throw Error('Filename is not held');held.delete(name);gate.release();}};
  File.prototype.text=async function(){
   const gate=held.get(this.name);if(!gate)return original.call(this);
   const record={name:this.name,pending:true,settled:false};records.push(record);
   try{await gate.promise;return await original.call(this);}finally{record.pending=false;record.settled=true;}
  };
 });
}
export async function hold(page,name){await page.evaluate(name=>window.__biolensFileTextDelay.hold(name),name);}
export async function pending(page,name){await expect.poll(()=>page.evaluate(name=>window.__biolensFileTextDelay.records.some(record=>record.name===name&&record.pending),name)).toBe(true);}
export async function release(page,name){
 await page.evaluate(name=>window.__biolensFileTextDelay.release(name),name);
 await expect.poll(()=>page.evaluate(name=>window.__biolensFileTextDelay.records.filter(record=>record.name===name).every(record=>record.settled),name)).toBe(true);
 // Drain normal parser/state scheduling after actual File.text completion.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
}
