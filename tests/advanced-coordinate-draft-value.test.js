import test from 'node:test';
import assert from 'node:assert/strict';
import {coordinateDraftValue,coordinateDraftRange} from '../shared/advanced-coordinate-draft.js';

test('partial coordinate text never becomes zero or NaN and complete decimals retain original precision semantics',()=>{
 for(const text of ['',' ','-','+','.','2e','2e-','NaN','Infinity','0x10','3x'])assert.equal(coordinateDraftValue(text,100).status,'incomplete',text);
 for(const [text,value] of [['0',0],['3e0',3],['3.0',3],['1e2',100],[' 4 ',4]])assert.deepEqual(coordinateDraftValue(text,100),{status:'ready',value});
 for(const text of ['-1','101','2.5','1e999'])assert.equal(coordinateDraftValue(text,100).status,'invalid',text);
 assert.equal(coordinateDraftValue('1',NaN).status,'unavailable');
});
test('paired commit validates both coordinates; explicit insertion only reads its boundary and preserves unused End',()=>{
 assert.deepEqual(coordinateDraftRange({start:'3e0',end:'7',length:10}),{status:'ready',range:{start:3,end:7}});
 assert.equal(coordinateDraftRange({start:'7',end:'3',length:10}).status,'invalid');
 assert.equal(coordinateDraftRange({start:'7',end:'-',length:10}).status,'incomplete');
 const draft={start:'7',end:'-',length:10};assert.deepEqual(coordinateDraftRange({...draft,mode:'insert'}),{status:'ready',range:{start:7,end:7}});assert.equal(draft.end,'-');
 assert.equal(coordinateDraftRange({start:'-',end:'2',length:10,mode:'insert'}).status,'incomplete');
});
