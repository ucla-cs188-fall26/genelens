// Root-authorized typed driver only; never invoked by ordinary focused GO.
import {fork,spawn} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {runDiagnosticFlow} from './socket-diagnostic-driver-flow.js';
import {ownedChild as owned} from './socket-diagnostic-owned-child.js';
import {retainedFixture} from './private-socket-fixture-retention.js';
import {STOP_SCHEMA} from './private-socket-stop-protocol.js';
const hash=raw=>createHash('sha256').update(raw).digest('hex');
async function bounded(promise, ms, label) {
 let timer;
 try {
  return await Promise.race([
   promise,
   new Promise((_, reject) => timer = setTimeout(() => reject(Error(label)), ms))
  ]);
 } finally {
  clearTimeout(timer);
 }
}
async function main(){
 if(process.argv.length!==4)throw Error('Typed request path and exactSHA required');
 const [requestPath, expected] = process.argv.slice(2), raw = await readFile(requestPath);
 if (!/^[a-f0-9]{64}$/.test(expected) || hash(raw) !== expected)
  throw Error('Typed request hash changed');
 const r = JSON.parse(raw);
 if (r.schema !== 'biolens-socket-driver-request/1' || r.diagnosticOnly !== true ||
     r.acceptance !== false || r.port !== 3114 || r.caseFiles.length !== 3)
  throw Error('Typed request changed');
 for (const pin of r.pins)
  if (hash(await readFile(pin.path)) !== pin.sha256)
   throw Error('Typed driver source pin changed');
 const nonce = randomBytes(32).toString('hex'), env = {...process.env};
 for (const name of Object.keys(env))
  if (name.startsWith('BIOLENS_') || name.startsWith('VITE_')) delete env[name];
 Object.assign(env, {
  HOST: '127.0.0.1', PORT: '3114', BIOLENS_DATA: path.join(r.output, 'data'),
  TEMP: path.join(r.output, 'temp'), TMP: path.join(r.output, 'temp'),
  BIOLENS_SERVER_SOCKET_DIAGNOSTIC: '1', BIOLENS_PRIVATE_STOP_NONCE: nonce,
  BIOLENS_PRIVATE_STOP_PARENT_PID: String(process.pid)
 });
 await mkdir(env.BIOLENS_DATA);
 await mkdir(env.TEMP);
 let server, browser, stage = 'starting', installedResolve, listeningResolve;
 const installed = new Promise(resolve => installedResolve = resolve),
  listening = new Promise(resolve => listeningResolve = resolve);
 let ipcCount = 0, healthRead = false, shutdownUntil = 0,
  installedPid = null, stoppingAcknowledged = false;
 const owner={
  start: async () => {
   server = owned(fork(r.bootstrap, [], {
    cwd: r.snapshot, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc']
   }), 'server', {stdout: 65536, stderr: 2097152});
   server.child.on('message', value => {
    const keys = value && typeof value === 'object' && !Array.isArray(value)
     ? Object.keys(value).sort().join(',') : '';
    ipcCount++;
    if (ipcCount === 1 && keys === 'event,pid,schema' &&
        value.schema === STOP_SCHEMA && value.event === 'INSTALLED' &&
        value.pid === server.child.pid) {
     installedPid = value.pid;
     installedResolve();
     return;
    }
    if (ipcCount === 2 && stage === 'stopping' && keys === 'event,schema' &&
        value.schema === STOP_SCHEMA && value.event === 'STOPPING') {
     stoppingAcknowledged = true;
     return;
    }
    server.invalidate('Invalid private IPC evidence');
   });
   server.child.stdout.on('data', () => {
    if (server.bytes('stdout').toString().includes('BioLens server listening on http://127.0.0.1:3114'))
     listeningResolve();
   });
  },
  ready: async () => {
   await bounded(Promise.race([
    Promise.all([installed, listening]), server.failed,
    server.exited.then(() => { throw Error('Server exited before readiness'); })
   ]), 10000, 'Server startup10s');
   if (server.failure) throw server.failure;
   stage = 'ready';
  },
  health: async () => {
   stage = 'health';
   await bounded(new Promise((resolve, reject) => {
    const req = http.get({host: '127.0.0.1', port: 3114, path: '/api/health', agent: false}, res => {
     let bytes = 0;
     res.on('data', chunk => { if ((bytes += chunk.length) > 4096) req.destroy(); });
     res.on('end', () => res.statusCode === 200 ? resolve() : reject(Error('Health not200')));
     res.on('error', () => reject(Error('Health response error')));
    });
    req.on('error', () => reject(Error('Health read error')));
    req.setTimeout(2000, () => req.destroy());
   }), 2000, 'Health2s');
   healthRead = true;
  },
  browser: async () => {
   stage = 'ready';
   const browserEnv = {...env};
   delete browserEnv.BIOLENS_SERVER_SOCKET_DIAGNOSTIC;
   delete browserEnv.BIOLENS_PRIVATE_STOP_NONCE;
   delete browserEnv.BIOLENS_PRIVATE_STOP_PARENT_PID;
   Object.assign(browserEnv, {
    BIOLENS_E2E_PRODUCTION: '1', BIOLENS_E2E_PORT: '3114',
    BIOLENS_SOCKET_BASE_CONFIG: path.join(r.snapshot, 'playwright.config.js'),
    PLAYWRIGHT_JSON_OUTPUT_FILE: path.join(r.output, 'report.json')
   });
   browser = owned(spawn(process.execPath, [
    r.playwrightCLI, 'test', ...r.caseFiles, '--config=' + r.config,
    '--retries=0', '--trace=on', '--reporter=line,json',
    '--output=' + path.join(r.output, 'part1')
   ], {
    cwd: r.snapshot, env: browserEnv, windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
   }), 'browser', {stdout: 4194304, stderr: 4194304});
   const exit = await bounded(browser.exited, 750000, 'Six original120s cases plus30s bounded orchestration');
   await bounded(browser.closed, 2000, 'BrowserEOF2s');
   if (browser.failure) throw browser.failure;
   return {
    exitCode: exit.code, signal: exit.signal, pipeEOF: browser.eof,
    ...Object.fromEntries(['stdout', 'stderr'].map(name => [name, {
     bytes: browser.bytes(name).length, sha256: hash(browser.bytes(name))
    }]))
   };
  },
  stop: async () => {
   stage = 'stopping';
   shutdownUntil = performance.now() + 10000;
   await bounded(new Promise((resolve, reject) => {
    if (!server.child.connected) return reject(Error('Owned IPC unavailable'));
    server.child.send({schema: STOP_SCHEMA, command: 'STOP', nonce}, error =>
     error ? reject(Error('Owned STOP delivery uncertain')) : resolve());
   }), 2000, 'Owned STOP delivery2s within shutdown10s');
  },
  serverExit: async () => {
   const exit = await bounded(
    Promise.race([server.exited, server.failed]),
    Math.max(0, shutdownUntil - performance.now()), 'Total STOP/shutdown10s'
   );
   stage = 'collecting';
   await bounded(server.closed, 2000, 'ServerEOF2s');
   if (server.failure) throw server.failure;
   if (exit.code !== 0 || exit.signal !== null || !stoppingAcknowledged)
    throw Error('Graceful acknowledged server exit0 required');
   stage = 'admitted';
  },
  cleanup: async () => {
   for (const item of [browser, server])
    if (item && !item.exit) item.child.kill('SIGKILL');
   await bounded(Promise.all([browser, server].filter(Boolean).map(item => item.closed)),
    3000, 'Owned child cleanup3s');
  },
  retain: async ({failed, result}) => {
   const retained = retainedFixture({
    stdout: server?.bytes('stdout') || Buffer.alloc(0),
    stderr: server?.bytes('stderr') || Buffer.alloc(0), nonce, stage,
    exit: server?.exit, eof: server?.eof,
    partial: !!server?.failure || !server?.eof, failed
   });
   const writes = [
    ['server-stdout.log', retained.logs.stdout.bytes],
    ['server-stderr.log', retained.logs.stderr.bytes],
    ['driver-receipt.json', JSON.stringify({
     schema: 'biolens-socket-driver/1', diagnosticOnly: true, acceptance: false,
     requestSha256: expected, healthRead,
     privateControl: {installedPid, stoppingAcknowledged, ipcRecords: ipcCount},
     browser: result, server: retained.receipt
    }, null, 2)]
   ];
   if (browser) for (const name of ['stdout', 'stderr'])
    writes.push(['browser-' + name + '.log', browser.bytes(name)]);
   const results = await Promise.allSettled(writes.map(([name, value]) =>
    writeFile(path.join(r.output, name), value, {flag: 'wx'})));
   if (results.some(item => item.status === 'rejected'))
    throw Error('Owned retention incomplete');
  }
 };
 const result = await runDiagnosticFlow(owner);
 if (result.exitCode !== 0) process.exitCode = 1;
}
main().catch(() => {
 console.error('Typed socket driver failed; retained evidence requires independent audit.');
 process.exitCode = 1;
});
