import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../e2e/v4-transition-intents.spec.js',import.meta.url),'utf8');
const begin=source.indexOf('  async function choose(a,b){'),end=source.indexOf('\n  await choose(3,4);',begin);assert.ok(begin>=0&&end>begin,'extract actual native helper');
const helper=source.slice(begin,end);
for(const initial of ['false','true'])test(`actual transition choose helper enables selection without toggling an already ${initial==='true'?'enabled':'disabled'} tool off`,async()=>{
 let pressed=initial,clicks=0;const filled=[],select={getAttribute:async name=>{assert.equal(name,'aria-pressed');return pressed;},click:async()=>{clicks++;pressed=pressed==='true'?'false':'true';}},page={getByRole:(role,options)=>{assert.equal(role,'button');if(options.name==='Select DNA in 3D')return select;assert.equal(options.name,'Select exact interval');return {click:async()=>filled.push('submit')};}},first={fill:async value=>filled.push(['first',value])},last={fill:async value=>filled.push(['last',value])},f={read:async()=>({state:{selection:{start:8,end:10}}})};
 const expect=actual=>({toHaveAttribute:async(name,value)=>assert.equal(await actual.getAttribute(name),value)});expect.poll=read=>({toEqual:async expected=>assert.deepEqual(await read(),expected)});
 const choose=Function('page','first','last','f','expect',`${helper};return choose;`)(page,first,last,f,expect);await choose(9,10);assert.equal(pressed,'true');assert.equal(clicks,initial==='true'?0:1);assert.deepEqual(filled,[['first','9'],['last','10'],'submit']);
});
