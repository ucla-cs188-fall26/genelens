import {act} from 'react';
// Advance the actual staged consumer rather than replace its projection result.
export function createProjectionTestScheduler(){
 let serial=0;const tasks=new Map();
 return {schedule(callback){tasks.set(++serial,callback);return serial;},cancel(handle){tasks.delete(handle);},
  async drain(){let steps=0;while(tasks.size){if(++steps>100000)throw Error('Fixture projection did not settle');const [handle,callback]=tasks.entries().next().value;tasks.delete(handle);await act(async()=>callback());}},
  get size(){return tasks.size;}};
}
