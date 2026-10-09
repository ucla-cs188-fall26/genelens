import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pythonRuntime, trackPython, stopPython } from "./python.js";
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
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
export async function researchArtifacts() {
  const root = path.resolve("research/results");
  try {
    return (await fs.readdir(root, { withFileTypes: true }))
      .filter((f) => f.isFile() && /\.(png|pdf|svg|csv|json|md)$/.test(f.name))
      .map((f) => ({
        name: f.name,
        url: "/api/research/artifacts/" + encodeURIComponent(f.name),
      }));
  } catch {
    return [];
  }
}
export function artifactPath(name) {
  if (!/^[\w.-]+\.(png|pdf|svg|csv|json|md)$/.test(name) || name.includes(".."))
    throw new Error("Invalid artifact filename.");
  return path.resolve("research/results", name);
}
