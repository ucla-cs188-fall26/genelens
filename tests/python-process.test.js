import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {trackPython,stopPython,stopAllPythonAndWait} from '../server/python.js';
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Owned process harness deadline')),4000);})]);}finally{clearTimeout(timer);}}
test('Windows job termination also stops the owned launcher descendant',{skip:process.platform!=='win32',timeout:12000},async()=>{
 const script="const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'});console.log(c.pid);setInterval(()=>{},1000);";
 const child=trackPython(spawn(process.execPath,['-e',script],{windowsHide:true,stdio:['ignore','pipe','ignore']}));
 let descendant;
 try {
  const [line]=await bounded(once(child.stdout,'data'));descendant=Number(line.toString().trim());
  assert(Number.isInteger(descendant));let parentExited=false;child.once('exit',()=>{parentExited=true;});
  await bounded(stopAllPythonAndWait());assert.equal(parentExited,true,'Immediate owned launcher exit is observed before shutdown helper resolves');
  let alive=true;
  for(let i=0;i<30&&alive;i++){
   try{process.kill(descendant,0);await new Promise(resolve=>setTimeout(resolve,100));}catch{alive=false;}
  }
  assert.equal(alive,false,'Owned interpreter descendant must not survive termination');
 }finally{
  try{await bounded(stopPython(child));}
  finally{if(descendant){try{process.kill(descendant);}catch{}}}
 }
});
