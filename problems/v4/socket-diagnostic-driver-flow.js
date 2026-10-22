// Pure injectable sequencing; callbacks own all IO and bounded timers.
export async function runDiagnosticFlow(owner){
 let originalError, result = null, cleanupError = null;
 try {
  await owner.start();
  await owner.ready();
  await owner.health();
  result = await owner.browser();
  await owner.stop();
  await owner.serverExit();
  return result;
 } catch (error) {
  originalError = error;
  throw error;
 } finally {
  try {
   await owner.cleanup();
  } catch (error) {
   cleanupError = error;
  }
  try {
   await owner.retain({failed: !!originalError || !!cleanupError, result});
  } catch (error) {
   if (!originalError) throw error;
  }
  if (cleanupError && !originalError) throw cleanupError;
 }
}
