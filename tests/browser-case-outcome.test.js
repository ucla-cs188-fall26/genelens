import test from 'node:test';
import assert from 'node:assert/strict';
import {isCleanBrowserPass} from '../problems/v4/browser-case-outcome.js';

test('browser evidence requires one actual expected pass, not merely an expected outcome',()=>{
  const clean={status:'expected',expectedStatus:'passed',results:[{status:'passed'}]};
  assert.equal(isCleanBrowserPass(clean),true);
  for(const candidate of [
    undefined, {}, {...clean,results:[]}, {...clean,results:undefined},
    {...clean,expectedStatus:undefined},
    {...clean,expectedStatus:'failed',results:[{status:'failed'}]},
    {...clean,expectedStatus:'skipped',results:[{status:'skipped'}]},
    {...clean,results:[{status:'timedOut'}]},
    {...clean,results:[{status:'interrupted'}]},
    {...clean,results:[{status:'failed'},{status:'passed'}]},
    {...clean,results:[{status:'passed'},{status:'passed'}]},
    {...clean,status:'flaky'}, {...clean,status:'unexpected'},
  ]) assert.equal(isCleanBrowserPass(candidate),false,JSON.stringify(candidate));
});
