import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import {stopOwnedPythonAndWait} from './python-shutdown.js';
const children = new Set();
export function trackPython(child) {
  children.add(child);
  child.once("exit", () => children.delete(child));
  // A failed kill can emit error while a successfully spawned child is live.
  // Keep that owned object tracked until exit; only failed spawn has no pid.
  child.on("error", () => {if(!child.pid||child.exitCode!==null||child.signalCode!==null)children.delete(child);});
  return child;
}
export async function stopPython(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    // Windows venv/py launchers create another interpreter process. Stop only
    // this owned process tree; killing its launcher alone leaves the job alive.
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"],
        { windowsHide: true, stdio: "ignore" });
      killer.once("error", () => { child.kill(); resolve(); });
      killer.once("exit", (code) => { if (code) child.kill(); resolve(); });
    });
  } else child.kill("SIGKILL");
}
export async function stopAllPython() {
  await Promise.all([...children].map(stopPython));
}
export async function stopAllPythonAndWait(){
  await stopOwnedPythonAndWait(children,stopPython);
}
export async function pythonRuntime() {
  if (process.env.BIOLENS_PYTHON)
    return { exe: process.env.BIOLENS_PYTHON, args: [] };
  const local = path.resolve(
    process.platform === "win32"
      ? ".venv/Scripts/python.exe"
      : ".venv/bin/python",
  );
  try {
    await fs.access(local);
    return { exe: local, args: [] };
  } catch {
    return {
      exe: process.platform === "win32" ? "py" : "python3",
      args: process.platform === "win32" ? ["-3.13"] : [],
    };
  }
}
