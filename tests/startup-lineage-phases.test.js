import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {STARTUP_PHASES} from '../server/startup-diagnostic.js';

test('startup phase budget assigns five finite milestones to original lineage work',async()=>{
 assert.deepEqual(STARTUP_PHASES,['preload','lineage-begin','walk-end','hash-end','git-root-end','git-head-end','git-status-end','lineage-end','init-begin','init-end','recovery-begin','recovery-end','listen-request','listening']);
 const source=await readFile(new URL('../server/build-lineage.js',import.meta.url),'utf8');
 const ordered=["roots.forEach(visit)","markStartupStage('walk-end')","const hash=createHash", "markStartupStage('hash-end')", "git('rev-parse','--show-toplevel')", "markStartupStage('git-root-end')", "git('rev-parse','HEAD')", "markStartupStage('git-head-end')", "git('status','--porcelain'", "markStartupStage('git-status-end')"];
 let previous=-1;
 for(const text of ordered){const index=source.indexOf(text);assert.ok(index>previous,'actual ordered boundary '+text);previous=index;}
});
