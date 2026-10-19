import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pythonRuntime, trackPython, stopPython } from "./python.js";
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {RESEARCH_ARTIFACT_SETS,researchArtifactEntry,researchArtifactUrl} from '../shared/research-artifact-catalog.js';
let active = 0;
const runningJobs=new Map();
export async function cancelResearch(workspaceId,runId){
  const job=runningJobs.get(runId);
  if(!job||job.workspaceId!==workspaceId)return {runId,status:'not-running'};
  job.cancelled=true;
  if(job.child)await stopPython(job.child);
  return {runId,status:'cancelled'};
}
export async function runResearch(kind, payload, context={}) {
  if (!["rare", "tissue", "nanopore"].includes(kind))
    throw new Error("Unknown research prototype.");
  if (active >= 2)
    throw new Error("Two research jobs are running. Try again shortly.");
  if(context.runId&&(!/^[\w-]{1,80}$/.test(context.runId)||runningJobs.has(context.runId)))throw new Error('Invalid or already active research run ID.');
  const control={workspaceId:context.workspaceId,cancelled:false,child:null};
  if(context.runId)runningJobs.set(context.runId,control);
  active++;
  try {
    const originalManifest=await createAnalysisRun({module:kind,input:payload,scope:'scenario',valueKind:'simulated',modelVersion:'biolens-research 0.1.0',outputType:kind==='rare'?'cohort-allocation':'report'});
    const manifest=context.runId?{...originalManifest,id:context.runId}:originalManifest;
    const runtime = await pythonRuntime();
    if(control.cancelled)return {status:'cancelled',manifest:finishAnalysisRun(manifest,'cancelled')};
    return await new Promise((resolve, reject) => {
      const child = spawn(
        runtime.exe,
        [...runtime.args, "-m", "biolens_research.api", kind],
        {
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
          env: {
            ...process.env,
            PYTHONPATH: path.resolve("research/src"),
            PYTHONUNBUFFERED: "1",
          },
        },
      );
      control.child=child;
      let output = "",
        errors = "";
      trackPython(child);
      const timer = setTimeout(() => {
        void stopPython(child);
        reject(
          new Error(
            "Research job exceeded three minutes. Reduce case count, horizon or solver time limit.",
          ),
        );
      }, 180000);
      child.stdout.on("data", (data) => {
        output += data;
        if (output.length > 12000000) {
          void stopPython(child);
          reject(
            new Error(
              "Research output exceeded 12 MB. Use the standalone experiment runner for large cohorts.",
            ),
          );
        }
      });
      child.stderr.on(
        "data",
        (data) => (errors = (errors + data).slice(-4000)),
      );
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(new Error("Python research runtime unavailable: " + e.message));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if(control.cancelled){resolve({status:'cancelled',manifest:finishAnalysisRun(manifest,'cancelled')});return;}
        try {
          const result = JSON.parse(output.trim());
          if (code || result.error) reject(new Error(result.error || errors));
          else resolve({...result,manifest:finishAnalysisRun(manifest)});
        } catch {
          reject(new Error("Research process failed: " + errors));
        }
      });
      child.stdin.end(JSON.stringify(payload));
    });
  } finally {
    active--;
    if(context.runId)runningJobs.delete(context.runId);
  }
}
async function requirePlainPath(target,regularFile=false){
  const absolute=path.resolve(target),parsed=path.parse(absolute);
  let current=parsed.root;
  const parts=absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  for(let index=0;index<=parts.length;index++){
    if(index)current=path.join(current,parts[index-1]);
    const stat=await fs.lstat(current);
    // Windows directory junctions are symbolic links to Node. realpath also
    // rejects redirection exposed by a filesystem's other reparse mechanisms.
    if(stat.isSymbolicLink()||path.relative(current,await fs.realpath(current))!=='')throw Error('Redirected research artifact paths are not allowed.');
    const leaf=index===parts.length;
    if((leaf&&regularFile)?!stat.isFile():!stat.isDirectory())throw Error('Invalid research artifact file type.');
  }
}
export async function artifactPath(name,setId=null,rootDirectory=path.resolve('research/results')) {
  const set=setId?researchArtifactEntry(setId,name).set:RESEARCH_ARTIFACT_SETS.find(item=>!item.directory&&item.files.includes(name));
  if(!set)throw Error('Unknown published research artifact.');
  const root=path.resolve(rootDirectory),target=path.resolve(root,set.directory,name),relative=path.relative(root,target);
  if(!relative||relative.startsWith('..'+path.sep)||path.isAbsolute(relative))throw Error('Invalid research artifact path.');
  await requirePlainPath(target,true);
  return target;
}
export async function researchArtifacts(rootDirectory=path.resolve('research/results')) {
  const files=[];
  for(const set of RESEARCH_ARTIFACT_SETS){
    const available=[];
    for(const name of set.files){
      try{await artifactPath(name,set.id,rootDirectory);available.push(name);}
      catch(error){if(error.code!=='ENOENT')throw error;}
    }
    const manifestUrl=available.includes(set.manifest)?researchArtifactUrl(set,set.manifest):null;
    for(const name of available)files.push({name,url:researchArtifactUrl(set,name),setId:set.id,module:set.module,label:set.label,status:set.status,modelVersion:set.modelVersion,source:set.source,valueKind:'simulated',limitations:set.limitations,manifestUrl});
  }
  return files;
}
