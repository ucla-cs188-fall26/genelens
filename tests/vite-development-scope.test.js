import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../vite.config.js';

test('development dependency scanning starts at the actual app entry, not archived worktree HTML',()=>{
 assert.deepEqual(config.optimizeDeps?.entries,['index.html']);
});
test('development watch scope excludes historical worktrees, disposable evidence and private data',()=>{
 const ignored=config.server?.watch?.ignored;
 assert.ok(Array.isArray(ignored));
 for(const directory of ['problems','artifacts','test-results','data','.venv'])assert.ok(ignored.includes(`**/${directory}/**`),directory);
 assert.equal(config.server.proxy['/api'],'http://127.0.0.1:3001');
 assert.equal(config.server.proxy['/socket'].ws,true);
 assert.equal(config.plugins.length,1,'actual React plugin is retained');
});
