import test from 'node:test';
import assert from 'node:assert/strict';
import {act} from 'react';
import {mountedChrome,chromeText} from './helpers/mounted-workspace-chrome.js';
import {createVerifiedToolActor} from './helpers/verified-tool-actor.js';

async function fixture(run){
 const actor=createVerifiedToolActor('rotation-precision');
 const calls=[],owner={},props={chromosomeSpan:1000,sceneLevel:'sequence',span:72,rotation:0.3,rotationOwner:owner,isRotationCurrent:()=>true,onDetail(){},onRotationChange:event=>calls.push(Number(event.target.value))};
 try{await mountedChrome('WorkspaceViewFooter',props,async f=>run({...f,calls,owner,field:()=>f.env.nativeNodes().find(node=>node.props['aria-label']==='Rotation in radians'),text:()=>f.env.nativeNodes().map(chromeText).join(' ')}));}finally{actor.retire();}
}

test('actual rotation slider shows its current radians and offers precise text input',()=>fixture(async f=>{
 assert.ok(f.field(),'MENU10 requires an actual precision input beside the slider');
 assert.match(f.text(),/0\.30 rad/);
 assert.equal(f.field().props.type,'text');
 assert.deepEqual(f.calls,[]);
}));
