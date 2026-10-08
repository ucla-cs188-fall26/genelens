import fs from "node:fs/promises";
import path from "node:path";
const dir = path.resolve(process.env.BIOLENS_DATA || "data");
const file = path.join(dir, "workspaces.json");
export let db = { users: {}, sessions: {}, workspaces: {} };
export async function init() {
  await fs.mkdir(dir, { recursive: true });
  try {
    db = JSON.parse(await fs.readFile(file, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
}
let writes = Promise.resolve();
export function save() {
  const text = JSON.stringify(db);
  writes = writes
    .catch(() => {})
    .then(async () => {
      await fs.writeFile(file + ".tmp", text);
      await fs.rename(file + ".tmp", file);
    });
  return writes;
}
