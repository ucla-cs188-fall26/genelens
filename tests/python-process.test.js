import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {trackPython,stopPython} from '../server/python.js';
test('Windows job termination also stops the owned launcher descendant',{skip:process.platform!=='win32'},async()=>{
 const script="const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'});console.log(c.pid);setInterval(()=>{},1000);";
 const child=trackPython(spawn(process.execPath,['-e',script],{windowsHide:true,stdio:['ignore','pipe','ignore']}));
 let descendant;
 try {
  const [line]=await once(child.stdout,'data');descendant=Number(line.toString().trim());
  assert(Number.isInteger(descendant));const done=once(child,'exit');
  await stopPython(child);await done;
  let alive=true;
  for(let i=0;i<30&&alive;i++){
   try{process.kill(descendant,0);await new Promise(resolve=>setTimeout(resolve,100));}catch{alive=false;}
  }
  assert.equal(alive,false,'Owned interpreter descendant must not survive termination');
 }finally{
  await stopPython(child);
  if(descendant){try{process.kill(descendant);}catch{}}
 }
});
