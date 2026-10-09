import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { dna } from "../shared/model.js";
import {createAnalysisRun,finishAnalysisRun} from '../shared/analysis-run.js';
import {applicationLineage} from '../shared/application-lineage.js';
import { pythonRuntime, trackPython, stopPython } from "./python.js";
import { observeJobStatus, jobInputHash } from './job-history.js';
const root = path.resolve(process.env.BIOLENS_DATA || "data", "models"),
  jobs = new Map();
const trainingControls=new Map();
let active = 0;
export function validateTraining(config) {
  if (
    !Array.isArray(config.pairs) ||
    config.pairs.length < 2 ||
    config.pairs.length > 1000
  )
    throw new Error("Provide 2–1,000 function/DNA training pairs.");
  for (const p of [...config.pairs, ...(config.validationPairs || [])]) {
    if (
      typeof p.function !== "string" ||
      !p.function.trim() ||
      p.function.length > 2000
    )
      throw new Error("Every pair needs a function description.");
    dna(p.dna);
  }
  for (const [k, min, max] of [
    ["steps", 1, 500],
    ["maxTokens", 32, 2048],
    ["learningRate", 0.000001, 0.01],
  ])
    if (
      config[k] !== undefined &&
      (!Number.isFinite(config[k]) || config[k] < min || config[k] > max)
    )
      throw new Error(`Invalid ${k} (${min}–${max}).`);
  if (config.steps !== undefined && !Number.isInteger(config.steps))
    throw new Error("Steps must be an integer.");
  return config;
}
const validate=validateTraining;
async function processJob(command, dir, config, onProgress, timeoutMs = 900000, control=null) {
  const runtime = await pythonRuntime(),
    file = path.join(dir, command + "-" + crypto.randomUUID() + ".json");
  await fs.writeFile(file, JSON.stringify(config));
  if(control?.cancelRequested)throw Object.assign(new Error('Training cancelled before process startup.'),{cancelled:true});
  const child = spawn(
    runtime.exe,
    [
      ...runtime.args,
      path.resolve("ml/function_dna.py"),
      command,
      "--config",
      file,
      "--output",
      dir,
    ],
    {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    },
  );
  let buffer = "",
    last = null,
    stderr = "";
  trackPython(child);
  if(control)control.child=child;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(async () => {
      await stopPython(child);
      reject(
        new Error(
          `Model job exceeded ${timeoutMs / 60000} minutes. Check network access or reduce the workload.`,
        ),
      );
    }, timeoutMs);
    child.stderr.on("data", (data) => (stderr = (stderr + data).slice(-5000)));
    child.stdout.on("data", (data) => {
      buffer += data;
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        try {
          last = JSON.parse(line);
          onProgress?.({ ...last, pid: child.pid });
        } catch {}
      }
    });
    child.on("error", (e) => {
      clearTimeout(timeout);
      reject(new Error("Python training runtime unavailable: " + e.message));
    });
    child.on("exit", (code) => {
      clearTimeout(timeout);
      if(control?.cancelRequested&&code!==0){reject(Object.assign(new Error('Training process termination confirmed.'),{cancelled:true}));return;}
      if (code !== 0 || last?.status === "failed")
        reject(
          new Error(
            last?.error || stderr || "Model process exited without a result.",
          ),
        );
      else resolve(last);
    });
  }).finally(async () => { if (command === "pretrained") { await fs.unlink(file).catch(() => {}); await fs.rmdir(dir).catch(() => {}); } });
}
export function validatePretrained(config) {
  if (!config || !["base", "chat"].includes(config.mode)) throw new Error("Choose base completion or pretrained chat.");
  const model = config.mode === "chat" ? "HuggingFaceTB/SmolLM2-135M-Instruct" : "HuggingFaceTB/SmolLM2-135M";
  if (config.model !== undefined && config.model !== model) throw new Error("Only the selected allowlisted pretrained model is supported.");
  if (typeof config.prompt !== "string" || !config.prompt.trim() || config.prompt.length > 12000) throw new Error("Enter a pretrained prompt of 1–12,000 characters.");
  if (config.messages !== undefined && (config.mode !== "chat" || !Array.isArray(config.messages) || config.messages.length > 16 ||
    config.messages.some(message => !message || !["system", "user", "assistant"].includes(message.role) || typeof message.content !== "string" || !message.content.trim() || message.content.length > 12000) ||
    config.messages.reduce((sum, message) => sum + message.content.length, 0) + config.prompt.length > 12000)) throw new Error("Chat history supports up to 16 messages and 12,000 total characters.");
  if (config.maxTokens !== undefined && (!Number.isInteger(config.maxTokens) || config.maxTokens < 1 || config.maxTokens > 256)) throw new Error("Pretrained generation length is 1–256 tokens.");
  if (config.temperature !== undefined && (!Number.isFinite(config.temperature) || config.temperature < 0 || config.temperature > 2)) throw new Error("Temperature is 0–2.");
  return { model, mode: config.mode, prompt: config.prompt, messages: config.messages?.map(({ role, content }) => ({ role, content })), maxTokens: config.maxTokens ?? 128, temperature: config.temperature ?? 0 };
}
export async function generatePretrained(workspaceId, config) {
  const executionApplication=applicationLineage();
  const checked = validatePretrained(config);
  if (active) throw new Error("A model job is already running. Wait for it to finish.");
  active++;
  try {
    const dir = checkpointDirectory(workspaceId, crypto.randomUUID());
    await fs.mkdir(dir, { recursive: true });
    return {...await processJob("pretrained", dir, checked, undefined, 300000),executionApplication};
  } finally { active--; }
}
export async function startTraining(
  workspaceId,
  config,
  onComplete,
  onProgress,
  dependencies={},
) {
  validate(config);
  if (active)
    throw new Error("A model job is already running. Wait for it to finish.");
  active++;
  const id = crypto.randomUUID(),
    dir = dependencies.directory||checkpointDirectory(workspaceId, id);
  try { await fs.mkdir(dir, { recursive: true }); }
  catch (error) { active--; throw error; }
  const job = {
    id,
    workspaceId,
    status: "loading",
    createdAt: Date.now(),
    baseModel: "HuggingFaceTB/SmolLM2-135M",
    manifest:await createAnalysisRun({module:'function-to-DNA-training',input:config,scope:'scenario',modelVersion:'HuggingFaceTB/SmolLM2-135M + LoRA',outputType:'report'}),
  };
  job.inputHash=jobInputHash(config); observeJobStatus(job,{source:'training-start'});
  jobs.set(id, job);
  const control={cancelRequested:false,child:null};trainingControls.set(id,control);
  (dependencies.processJob||processJob)("train", dir, config, (progress) => {
    Object.assign(job, {...progress,...(control.cancelRequested?{status:'cancelling'}:{})});
    observeJobStatus(job,{source:'training-progress'});
    onProgress?.(job);
  },900000,control)
    .then(async (result) => {
      Object.assign(job, result);
      if(job.cancellation)job.cancellation={...job.cancellation,status:'not-cancelled',observedAt:Date.now()};
      observeJobStatus(job,{source:'training-result'});
      job.manifest=finishAnalysisRun(job.manifest);
      await onComplete({ ...job, completedAt: Date.now() });
    })
    .catch(async (e) => {
      job.status = e.cancelled ? 'cancelled' : "failed";
      job.error = e.message;
      if(job.cancellation)job.cancellation={...job.cancellation,status:e.cancelled?'confirmed':'unknown',observedAt:Date.now()};
      observeJobStatus(job,{source:'training-error'});
      job.manifest=finishAnalysisRun(job.manifest,e.cancelled?'cancelled':'failed',{error:e.message});
      await onComplete({ ...job, completedAt: Date.now() });
    })
    .finally(() => {
      active--;
      trainingControls.delete(id);
    });
  return job;
}
export async function cancelTraining(workspaceId,id,persist=async()=>{},stop=stopPython) {
  const job=jobs.get(id),control=trainingControls.get(id);
  if(!job||job.workspaceId!==workspaceId)throw Object.assign(new Error('Active training job not found in this workspace.'),{status:404});
  if(!control||['complete','completed','failed','cancelled'].includes(job.status))return job;
  if(control.cancelRequested)return job;
  const previousStatus=job.status;
  control.cancelRequested=true;job.status='cancelling';job.cancellation={status:'requested',requestedAt:Date.now()};
  observeJobStatus(job,{source:'cancellation-requested'});
  try{await persist(job);}catch(error){control.cancelRequested=false;job.status=previousStatus;job.cancellation={status:'not-dispatched',error:error.message};throw error;}
  if(control.child)try{await stop(control.child);}catch(error){job.cancellation={...job.cancellation,status:'unknown',error:error.message};observeJobStatus(job,{source:'cancellation-error'});await persist(job);}
  return job;
}
export function progress(models) {
  return models.map((m) => ({
    ...m,
    ...jobs.get(m.id),
    ...((m.status === "loading" || m.status === "training" || m.status === 'cancelling') && !jobs.has(m.id)
      ? {
          status: "interrupted",
          error:
            "Server restarted during this training job. Start a new training run.",
        }
      : {}),
  }));
}
export async function generate(workspaceId, model, config) {
  const executionApplication=applicationLineage();
  if (active)
    throw new Error("A model job is already running. Wait for it to finish.");
  validateGeneration(model,config);
  active++;
  try {
    return {...await processJob("generate",checkpointDirectory(workspaceId, model.id),config),executionApplication};
  } finally { active--; }
}
export function validateGeneration(model,config) {
  if (model.status !== "complete")
    throw new Error("Choose a completed training run.");
  if (
    typeof config.function !== "string" ||
    !config.function.trim() ||
    config.function.length > 2000
  )
    throw new Error("Enter a function description.");
  if (
    config.maxTokens !== undefined &&
    (!Number.isInteger(config.maxTokens) ||
      config.maxTokens < 1 ||
      config.maxTokens > 1000)
  )
    throw new Error("Generation length is 1–1,000 tokens.");
  if (
    config.temperature !== undefined &&
    (!Number.isFinite(config.temperature) ||
      config.temperature < 0 ||
      config.temperature > 2)
  )
    throw new Error("Temperature is 0–2.");
}
export function checkpointDirectory(workspaceId, modelId) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(workspaceId) || !uuid.test(modelId))
    throw new Error("Invalid checkpoint identity.");
  return path.join(root, workspaceId, modelId);
}
