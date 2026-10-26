// Opt-in observation only. No source/workspace/job identity is accepted here.
export const STARTUP_PHASES=Object.freeze(['preload','lineage-begin','walk-end','hash-end','git-root-end','git-head-end','git-status-end','lineage-end','init-begin','init-end','recovery-begin','recovery-end','listen-request','listening']);
const disabled=Object.freeze({mark(){return false;}});
export function createStartupStageDiagnostic(options={}){
 let clock,write;
 try{
  if(options?.enabled!==true)return disabled;
  clock=options.readUptimeMs??(()=>process.uptime()*1000);
  // Console's default ignoreErrors handling also protects closed diagnostic pipes.
  write=options.write??(line=>console.error('%s',line.slice(0,-1)));
 }catch{return disabled;}
 if(typeof clock!=='function'||typeof write!=='function')return disabled;
 let seen=0,lastPhase=-1,lastUptime=-1;
 return Object.freeze({mark(stage){
  if(typeof stage!=='string')return false;
  try{
   const index=STARTUP_PHASES.indexOf(stage);
   if(index<0||index<=lastPhase||(seen&(1<<index)))return false;
   seen|=1<<index;
   const uptimeMs=clock();
   if(typeof uptimeMs!=='number'||!Number.isFinite(uptimeMs)||uptimeMs<0||uptimeMs<lastUptime)return false;
   lastPhase=index;lastUptime=uptimeMs;
   write('BIOLENS_SERVER_STARTUP '+JSON.stringify({stage,uptimeMs})+'\n');return true;
  }catch{return false;}
 }});
}
const diagnostic=createStartupStageDiagnostic({enabled:process.env.BIOLENS_SERVER_STARTUP_DIAGNOSTIC==='1'});
export const markStartupStage=stage=>diagnostic.mark(stage);
