import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { dna } from "../shared/model.js";
import { pythonRuntime, trackPython, stopPython } from "./python.js";
const root = path.resolve(process.env.BIOLENS_DATA || "data", "models"),
  jobs = new Map();
let active = 0;
function validate(config) {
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
async function processJob(command, dir, config, onProgress) {
  const runtime = await pythonRuntime(),
    file = path.join(dir, command + "-" + crypto.randomUUID() + ".json");
  await fs.writeFile(file, JSON.stringify(config));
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
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      void stopPython(child);
      reject(
        new Error(
          "Model job exceeded 15 minutes. Check network access or reduce the training workload.",
        ),
      );
    }, 900000);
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
      if (code !== 0 || last?.status === "failed")
        reject(
          new Error(
            last?.error || stderr || "Model process exited without a result.",
          ),
        );
      else resolve(last);
    });
  });
}
export async function startTraining(
  workspaceId,
  config,
  onComplete,
  onProgress,
) {
  validate(config);
  if (active)
    throw new Error("A model job is already running. Wait for it to finish.");
  active++;
  const id = crypto.randomUUID(),
    dir = checkpointDirectory(workspaceId, id);
  try { await fs.mkdir(dir, { recursive: true }); }
  catch (error) { active--; throw error; }
  const job = {
    id,
    workspaceId,
    status: "loading",
    createdAt: Date.now(),
    baseModel: "HuggingFaceTB/SmolLM2-135M",
  };
  jobs.set(id, job);
  processJob("train", dir, config, (progress) => {
    Object.assign(job, progress);
    onProgress?.(job);
  })
    .then(async (result) => {
      Object.assign(job, result);
      await onComplete({ ...job, completedAt: Date.now() });
    })
    .catch(async (e) => {
      job.status = "failed";
      job.error = e.message;
      await onComplete({ ...job, completedAt: Date.now() });
    })
    .finally(() => {
      active--;
    });
  return job;
}
export function progress(models) {
  return models.map((m) => ({
    ...m,
    ...jobs.get(m.id),
    ...((m.status === "loading" || m.status === "training") && !jobs.has(m.id)
      ? {
          status: "interrupted",
          error:
            "Server restarted during this training job. Start a new training run.",
        }
      : {}),
  }));
}
export async function generate(workspaceId, model, config) {
  if (active)
    throw new Error("A model job is already running. Wait for it to finish.");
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
  active++;
  try {
    return await processJob(
      "generate",
      checkpointDirectory(workspaceId, model.id),
      config,
    );
  } finally {
    active--;
  }
}
export function checkpointDirectory(workspaceId, modelId) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(workspaceId) || !uuid.test(modelId))
    throw new Error("Invalid checkpoint identity.");
  return path.join(root, workspaceId, modelId);
}
