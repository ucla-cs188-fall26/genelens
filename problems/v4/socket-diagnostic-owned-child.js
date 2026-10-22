// Injectable EventEmitter child contract, shared by actual driver and pure fakes.
export function ownedChild(child,label,caps){
 const chunks = {stdout: [], stderr: []}, size = {stdout: 0, stderr: 0};
 let failure = null, exit = null, eof = false, rejectFailure;
 const failed = new Promise((_, reject) => rejectFailure = reject);
 failed.catch(() => {});
 const invalidate = reason => {
  if (!failure) {
   failure = Error(reason);
   try {
    child.kill('SIGKILL');
   } catch {
    // Outer owned Job remains responsible; never throw from a data/IPC listener.
    failure = Error(label + ' owned kill uncertain');
   }
   rejectFailure(failure);
  }
 };
 for (const name of ['stdout', 'stderr']) child[name].on('data', raw => {
  if (failure) return;
  size[name] += raw.length;
  if (size[name] > caps[name]) {
   invalidate(label + ' logcap');
   return;
  }
  chunks[name].push(Buffer.from(raw));
 });
 const actualExit = new Promise(resolve => child.once('exit', (code, signal) => {
  exit = {code, signal};
  resolve(exit);
 })), closed = new Promise(resolve => child.once('close', () => {
  eof = true;
  resolve();
 }));
 child.once('error', () => {
  failure = Error(label + ' process error');
  rejectFailure(failure);
 });
 const exited = Promise.race([actualExit, failed]);
 exited.catch(() => {});
 return {
  child, exited, closed, failed, invalidate,
  get exit() { return exit; },
  get eof() { return eof; },
  get failure() { return failure; },
  bytes: name => Buffer.concat(chunks[name])
 };
}
