// No default action, external dependencies, subprocesses or scientific intake.
import {acquireTechnicalCrosswalk} from './acquire-technical-crosswalk.mjs';
if(process.argv.length===3&&['--ownership-probe-complete','--ownership-probe-timeout'].includes(process.argv[2])){
 const kind=process.argv[2]==='--ownership-probe-complete'?'complete':'timeout';
 await new Promise(resolve=>setTimeout(resolve,kind==='complete'?2000:3000));
 process.stdout.write(JSON.stringify({status:'PROBE_ONLY',kind,acquisitionInvoked:false})+'\n');
}else if(process.argv.length!==3||process.argv[2]!=='--metadata-root-go'){
 process.stderr.write('Explicit --metadata-root-go required; no acquisition started.\n');process.exitCode=2;
}else{
 try{const proposal=await acquireTechnicalCrosswalk({rootGo:true});process.stdout.write(JSON.stringify({status:'COMPLETED_UNREVIEWED',commit:proposal.commit,sha256:proposal.sha256,bytes:proposal.byteLength,scientificAcceptance:false})+'\n');}
 catch(error){process.stderr.write(JSON.stringify({status:'FAILED',message:String(error.message).slice(0,2048),scientificAcceptance:false})+'\n');process.exitCode=1;}
}
