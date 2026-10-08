import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { pythonRuntime, trackPython, stopPython } from "./python.js";
let active = 0;
export async function runResearch(kind, payload) {
  if (!["rare", "tissue", "nanopore"].includes(kind))
    throw new Error("Unknown research prototype.");
  if (active >= 2)
    throw new Error("Two research jobs are running. Try again shortly.");
  active++;
  try {
    const runtime = await pythonRuntime();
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
      child.on("exit", (code) => {
        clearTimeout(timer);
        try {
          const result = JSON.parse(output.trim());
          if (code || result.error) reject(new Error(result.error || errors));
          else resolve(result);
        } catch {
          reject(new Error("Research process failed: " + errors));
        }
      });
      child.stdin.end(JSON.stringify(payload));
    });
  } finally {
    active--;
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
