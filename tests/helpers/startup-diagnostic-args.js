export function startupDiagnosticArgs(original,environment=process.env){
 return environment.BIOLENS_SERVER_STARTUP_DIAGNOSTIC==='1'
  ?['--import',new URL('../../server/startup-diagnostic-preload.js',import.meta.url).href,...original]
  :original;
}
