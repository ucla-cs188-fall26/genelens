import fs from "node:fs/promises";
import path from "node:path";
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
