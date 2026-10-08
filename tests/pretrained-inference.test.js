import test from "node:test";
import assert from "node:assert/strict";
import { validatePretrained } from "../server/training.js";

test("pretrained inference uses fixed base/chat models without any checkpoint", () => {
  const base = validatePretrained({ mode: "base", prompt: "Once upon a time" });
  assert.equal(base.model, "HuggingFaceTB/SmolLM2-135M");
  assert.equal(base.maxTokens, 128);
  const history = [{ role: "system", content: "Answer briefly." }];
  const chat = validatePretrained({ mode: "chat", prompt: "What is a gene?", messages: history, maxTokens: 32 });
  assert.equal(chat.model, "HuggingFaceTB/SmolLM2-135M-Instruct");
  history[0].content = "Changed";
  assert.equal(chat.messages[0].content, "Answer briefly.");
  assert.equal(chat.modelId, undefined);
});
test("pretrained inference rejects unsupported models and unbounded inputs", () => {
  for (const changes of [{ mode: "other" }, { model: "../arbitrary" }, { prompt: "" }, { prompt: "x".repeat(12001) },
    { maxTokens: 257 }, { maxTokens: 0 }, { maxTokens: 2.5 }, { temperature: NaN }, { temperature: 3 },
    { messages: [{ role: "tool", content: "test" }] }, { messages: [{}] }, { messages: Array(17).fill({ role: "user", content: "hello" }) },
    { messages: [{ role: "user", content: "x".repeat(12000) }] }])
    assert.throws(() => validatePretrained({ mode: "chat", prompt: "Hello", ...changes }));
  assert.throws(() => validatePretrained({ mode: "base", prompt: "Hello", messages: [] }));
});
