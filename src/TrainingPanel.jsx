import React, { useState, useEffect, useRef } from "react";
import {
  BrainCircuit,
  Play,
  Download,
  Dna,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { api, download } from "./api.js";
import { trainingExample } from "../shared/training-example.js";
import {createAnalysisRun,finishAnalysisRun,analysisCurrency} from '../shared/analysis-run.js';
export default function TrainingPanel({ work, onError, onCreate, readOnly = false }) {
  const [config, setConfig] = useState(
      JSON.stringify(trainingExample, null, 2),
    ),
    [models, setModels] = useState(work.state.models || []),
    [modelId, setModelId] = useState(""),
    [functionText, setFunctionText] = useState(
      "DNA containing the EcoRI recognition site GAATTC",
    ),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [temperature, setTemperature] = useState(0);
  const [pretrainedMode, setPretrainedMode] = useState("chat"), [pretrainedPrompt, setPretrainedPrompt] = useState("Explain what a gene is in two sentences."),
    [pretrainedResult, setPretrainedResult] = useState(null), [pretrainedBusy, setPretrainedBusy] = useState(false), [pretrainedMessages, setPretrainedMessages] = useState([]);
  const pretrainedEpoch = useRef(0);
  useEffect(() => { pretrainedEpoch.current++; setPretrainedResult(null); setPretrainedBusy(false); setPretrainedMessages([]); return () => { pretrainedEpoch.current++; }; }, [work.id]);
  async function runPretrained() {
    if (readOnly || pretrainedBusy) return;
    const epoch = pretrainedEpoch.current;
    setPretrainedBusy(true); setPretrainedResult(null);
    try {
      const response = await api(`/workspaces/${work.id}/pretrained-generate`, { mode: pretrainedMode, prompt: pretrainedPrompt,
        ...(pretrainedMode === "chat" ? { messages: pretrainedMessages } : {}), maxTokens: 128, temperature: 0 });
      if (epoch === pretrainedEpoch.current) {
        setPretrainedResult(response);
        if (pretrainedMode === "chat" && response.text) setPretrainedMessages([...pretrainedMessages, { role: "user", content: pretrainedPrompt }, { role: "assistant", content: response.text }]);
      }
    } catch (error) { if (epoch === pretrainedEpoch.current) onError(error.message); }
    finally { if (epoch === pretrainedEpoch.current) setPretrainedBusy(false); }
  }
  useEffect(() => {
    if (readOnly) {
      setModels(work.state.models || []);
      setModelId(work.state.models?.findLast((model) => model.status === "complete")?.id || "");
      setResult(work.state.designs?.at(-1) || null);
      return;
    }
    let stopped = false;
    async function poll() {
      try {
        const ms = await api("/workspaces/" + work.id + "/models");
        if (!stopped) {
          setModels(ms);
          const done = ms.findLast((m) => m.status === "complete");
          if (done) setModelId((id) => id || done.id);
        }
      } catch (e) {
        if (!stopped) onError(e.message);
      }
    }
    poll();
    const timer = setInterval(poll, 2000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [work.id, readOnly, readOnly ? work.state : null]);
  async function train() {
    if (readOnly || pretrainedBusy) return;
    setBusy(true);
    try {
      const job = await api(
        "/workspaces/" + work.id + "/train",
        JSON.parse(config),
      );
      setModels((ms) => [...ms, job]);
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    if (readOnly || pretrainedBusy) return;
    setBusy(true);
    setResult(null);
    try {
      const input={
          modelId,
          function: functionText,
          maxTokens: 100,
          temperature,
        };
      const epoch=pretrainedEpoch.current;
      const manifest=await createAnalysisRun({module:'function-to-DNA',input,state:work.state,modelVersion:modelId,outputType:'proposed-sequence'});
      const generated=await api("/workspaces/" + work.id + "/generate",input);
      if(epoch===pretrainedEpoch.current)setResult({...generated,manifest:finishAnalysisRun(manifest)});
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const active = models.some((m) => ["training", "loading"].includes(m.status));
  const resultCurrency=result?.manifest?analysisCurrency(result.manifest,work.state,{modelId,function:functionText,maxTokens:100,temperature}):'incompatible';
  return (
    <section className="optimization">
      <div className="section-title">
        <div>
          <span className="eyebrow">FUNCTION → DNA</span>
          <h2>Inverse design lab</h2>
          <p>
            Fine-tune a language model on paired function descriptions and DNA
            sequences.
          </p>
        </div>
        <span className="chip">
          <BrainCircuit size={15} />
          SmolLM2 · 135M parameters · LoRA
        </span>
      </div>
      <p className="assumption">
        {readOnly && "Historical snapshot: training and generation are disabled. "}
        The included examples teach restriction-site and peptide encoding tasks.
        They verify the training workflow; they do not establish general
        biological design capability. Upload curated function/DNA pairs and an
        independent validation set for your intended task.
      </p>
      <section className="studio-input pretrained-playground" aria-label="Pretrained model playground">
        <h3>Pretrained model playground · no training required</h3>
        <p>Run the original pretrained weights locally on the server. Chat uses SmolLM2-135M-Instruct; base completion uses SmolLM2-135M. These are small language models, not DNA design validators.</p>
        <label className="field-label" htmlFor="pretrained-mode">Pretrained mode</label>
        <select id="pretrained-mode" value={pretrainedMode} disabled={pretrainedBusy} onChange={event => { setPretrainedMode(event.target.value); setPretrainedResult(null); setPretrainedMessages([]); }}>
          <option value="chat">Pretrained chat · SmolLM2-135M-Instruct</option><option value="base">Base text completion · SmolLM2-135M</option>
        </select>
        <label className="field-label" htmlFor="pretrained-prompt">Pretrained model prompt</label>
        <textarea id="pretrained-prompt" aria-label="Pretrained model prompt" rows={4} maxLength={12000} value={pretrainedPrompt} disabled={pretrainedBusy || readOnly} onChange={event => setPretrainedPrompt(event.target.value)} />
        <button type="button" disabled={readOnly || busy || active || pretrainedBusy || !pretrainedPrompt.trim() || (pretrainedMode === "chat" && pretrainedMessages.length > 16)} onClick={runPretrained}>{pretrainedBusy ? "Loading / generating pretrained response…" : "Run pretrained model"}</button>
        {pretrainedMode === "chat" && pretrainedMessages.length > 0 && <><button type="button" disabled={pretrainedBusy} onClick={() => { setPretrainedMessages([]); setPretrainedResult(null); }}>Clear pretrained conversation</button>
          <small>{pretrainedMessages.length / 2} turns retained locally in this panel. Clear the conversation if message or context limits are reached; history is never silently trimmed.</small></>}
        <p>First use downloads and caches public Hugging Face weights; later runs reuse them. CUDA is used if available, otherwise CPU. One model job runs at a time, with a five-minute limit. Prompts exceeding model context are rejected, never silently truncated.</p>
        {pretrainedResult && <div aria-label="Pretrained model response"><pre className="sequence-result">{pretrainedResult.text || "Model ended without additional text."}</pre>
          <p>{pretrainedResult.model} · {pretrainedResult.device} · {pretrainedResult.promptTokens} input / {pretrainedResult.generatedTokens} generated tokens</p><p className="assumption">{pretrainedResult.limitations}</p></div>}
      </section>
      <div className="studio-grid">
        <div className="studio-input">
          <div className="panel-header">
            <h3>Train a model</h3>
            <button
              onClick={() => download("function-dna-dataset.json", config)}
            >
              Export dataset
            </button>
          </div>
          <div className="inline-actions">
            <label className="button">
              Import paired dataset
              <input
                type="file"
                accept=".json"
                hidden
                onChange={async (e) => {
                  try {
                    const text = await e.target.files[0].text();
                    JSON.parse(text);
                    setConfig(text);
                  } catch (e) {
                    onError(e.message);
                  }
                }}
              />
            </label>
            <button
              onClick={() =>
                setConfig(JSON.stringify(trainingExample, null, 2))
              }
            >
              Reset example
            </button>
          </div>
          <label className="field-label" htmlFor="training-config">
            Training configuration & function/DNA pairs
          </label>
          <textarea
            id="training-config"
            className="json-editor"
            spellCheck="false"
            value={config}
            onChange={(e) => setConfig(e.target.value)}
          />
          <button
            className="primary run-solver"
            disabled={readOnly || busy || active || pretrainedBusy}
            onClick={train}
          >
            <Play size={15} />
            {active ? "Training in progress…" : "Start supervised fine-tuning"}
          </button>
          <small>
            Runs in a separate Python process. Downloads the pretrained model
            once, trains LoRA adapters, and saves checkpoints and metrics to
            your workspace. CPU and CUDA are supported.
          </small>
        </div>
        <div className="studio-output">
          <div className="panel-header">
            <h3>Training runs</h3>
          </div>
          {!models.length && (
            <div className="empty-solution">
              <BrainCircuit size={38} />
              <h3>A model built from your evidence</h3>
              <p>
                Training progress, losses and held-out evaluation will appear
                here. All runs are saved in version history.
              </p>
            </div>
          )}
          {models
            .slice()
            .reverse()
            .map((m) => (
              <div className="training-run" key={m.id}>
                <div className="solver-status">
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>{m.status}</strong>
                    <span>
                      {m.baseModel} ·{" "}
                      {m.metrics?.device || m.device || "Preparing runtime"}
                    </span>
                  </div>
                </div>
                {m.status === "failed" || m.status === "interrupted" ? (
                  <p>{m.error}</p>
                ) : null}
                {m.step && (
                  <div className="training-progress">
                    <progress max={m.steps} value={m.step} />
                    <span>
                      Step {m.step} / {m.steps} · loss {m.loss.toFixed(4)}
                    </span>
                  </div>
                )}
                {m.metrics && (
                  <>
                    <div className="result-metric">
                      <span>
                        TRAINING LOSS ·{" "}
                        {m.metrics.trainableParameters.toLocaleString()}{" "}
                        TRAINABLE PARAMETERS
                      </span>
                      <strong>{m.metrics.trainLoss.toFixed(4)}</strong>
                    </div>
                    {m.metrics.validationLoss !== null && (
                      <p>
                        Held-out loss {m.metrics.validationLoss.toFixed(4)} ·
                        perplexity {m.metrics.validationPerplexity.toFixed(2)} ·{" "}
                        {m.metrics.validationPairs} pairs
                      </p>
                    )}
                    <svg
                      className="loss-chart"
                      viewBox="0 0 360 90"
                      role="img"
                      aria-label="Training loss curve"
                    >
                      <polyline
                        fill="none"
                        stroke="#66dfb1"
                        strokeWidth="2"
                        points={m.metrics.losses
                          .map(
                            (loss, i) =>
                              `${10 + (i / Math.max(1, m.metrics.losses.length - 1)) * 340},${80 - (loss / Math.max(...m.metrics.losses, 1)) * 70}`,
                          )
                          .join(" ")}
                      />
                    </svg>
                    <div className="inline-actions">
                      {[
                        "adapter_model.safetensors",
                        "adapter_config.json",
                        "metrics.json",
                        "dataset.json",
                      ].map((file) => (
                        <a
                          className="button"
                          key={file}
                          href={
                            "/api/workspaces/" +
                            work.id +
                            "/models/" +
                            m.id +
                            "/" +
                            file
                          }
                          download
                        >
                          <Download size={11} />
                          {file}
                        </a>
                      ))}
                    </div>
                  </>
                )}
              </div>
            ))}
        </div>
      </div>
      <div className="generation-panel">
        <div className="panel-header">
          <h2>Generate a DNA candidate</h2>
          <Dna size={20} />
        </div>
        <label className="field-label">Trained model</label>
        <select
          aria-label="Trained model"
          value={modelId}
          onChange={(e) => setModelId(e.target.value)}
        >
          <option value="">Select a completed run</option>
          {models
            .filter((m) => m.status === "complete")
            .map((m) => (
              <option key={m.id} value={m.id}>
                {new Date(m.createdAt).toLocaleString()} · {m.metrics?.steps}{" "}
                steps
              </option>
            ))}
        </select>
        <label className="field-label">Desired function</label>
        <textarea
          aria-label="Desired function"
          className="dna-input"
          style={{ fontFamily: "inherit" }}
          value={functionText}
          onChange={(e) => setFunctionText(e.target.value)}
        />
        <div className="inline-actions">
          <label>
            Temperature{" "}
            <input
              aria-label="Generation temperature"
              type="number"
              min="0"
              max="2"
              step=".1"
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </label>
          <button
            className="primary"
            disabled={readOnly || !modelId || busy || active || pretrainedBusy}
            onClick={generate}
          >
            {busy ? <Loader2 size={14} className="spin" /> : <Play size={14} />}
            Generate DNA
          </button>
        </div>
        {result && (
          <>
            <pre className="sequence-result">
              {result.sequence ||
                "The model generated an end-of-sequence token."}
            </pre>
            <p className="assumption">{result.limitations}</p>
            <p className="assumption">Proposal {resultCurrency} · predicted sequence, not validated function. {resultCurrency!=='current'&&'Generate again against the current inputs before opening this proposal.'}</p>
            <button onClick={()=>download('dna-proposal.json',JSON.stringify(result,null,2))}>Export proposal and run inputs</button>
            <button
              disabled={readOnly || !result.sequence || resultCurrency!=='current'}
              onClick={() =>
                resultCurrency==='current'&&onCreate(result.sequence, "Generated DNA candidate",result.manifest)
              }
            >
              <Dna size={14} />
              Open candidate in genome workspace
            </button>
          </>
        )}
      </div>
    </section>
  );
}
