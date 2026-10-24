import test from 'node:test';
import assert from 'node:assert/strict';
import {createScientificDestinationFocus} from '../shared/scientific-destination-focus.js';

test('explicit click-only task choice retires only the matching owned pending request',()=>{
 const controller=createScientificDestinationFocus(),scope={},token={},request={id:'protein.predict',token,isCurrent:()=>true};
 controller.begin({scope,panel:'alphafold',request});
 assert.equal(controller.pending(scope,request.id),true);
 assert.equal(controller.focus(scope,request.id,{focus(){throw Error('hidden task must not focus');}},null,{ready:false}),false);
 assert.equal(controller.pending(scope,request.id),true,'readiness does not consume the command');
 assert.equal(typeof controller.cancel,'function','explicit task choice needs a scoped cancellation API');
 assert.equal(controller.cancel({},token),false);
 assert.equal(controller.cancel(scope,{}),false);
 assert.equal(controller.pending(scope,request.id),true);
 assert.equal(controller.cancel(scope,token),true);
 assert.equal(controller.pending(scope,request.id),false);
 controller.begin({scope,panel:'alphafold',request});
 assert.equal(controller.pending(scope,request.id),false,'cancelled token cannot reassert after a task render');
 const next={...request,token:{}};
 controller.begin({scope,panel:'alphafold',request:next});
 assert.equal(controller.cancel(scope,token),false,'retired click cannot cancel a replacement request');
 assert.equal(controller.pending(scope,next.id),true);
});
