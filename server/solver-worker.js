import { parentPort } from "node:worker_threads";
import { optimize } from "./optimization.js";
import { runAncestryClassifier } from './ancestry-classifier.js';
parentPort.on("message", async ({ kind, input }) => {
  try {
    parentPort.postMessage({ result: await (kind === 'ancestry-classifier' ? runAncestryClassifier(input) : optimize(kind, input)) });
  } catch (e) {
    parentPort.postMessage({ error: e.message });
  }
});
