import React, { useState, useEffect } from "react";
import {
  FlaskConical,
  Play,
  Download,
  LineChart,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { api, download } from "./api.js";
import {
  researchProjects,
  researchExamples,
} from "../shared/research-examples.js";
const format = (x) =>
  typeof x === "number"
    ? Math.abs(x) >= 1000
      ? x.toLocaleString(undefined, { maximumFractionDigits: 2 })
      : x.toFixed(4)
    : String(x ?? "—");
function LinePlot({ rows, xKey, yKey, label }) {
  const points = rows.filter(
    (r) => Number.isFinite(r[xKey]) && Number.isFinite(r[yKey]),
  );
  if (!points.length) return null;
  const xMax = Math.max(1, ...points.map((r) => r[xKey])),
    yMax = Math.max(0.01, ...points.map((r) => r[yKey]));
  return (
    <div className="research-chart">
      <strong>{label}</strong>
      <svg viewBox="0 0 460 160" role="img" aria-label={label}>
        <line x1="35" x2="445" y1="135" y2="135" stroke="#36515d" />
        <line x1="35" x2="35" y1="12" y2="135" stroke="#36515d" />
        <polyline
          fill="none"
          stroke="#66dfb1"
          strokeWidth="2"
          points={points
            .map(
              (r) =>
                `${35 + (r[xKey] / xMax) * 410},${135 - (r[yKey] / yMax) * 115}`,
            )
            .join(" ")}
        />
        <text x="35" y="154" fill="#7e9eaf" fontSize="10">
          0
        </text>
        <text x="435" y="154" fill="#7e9eaf" fontSize="10">
          {xMax.toFixed(0)}
        </text>
        <text x="4" y="16" fill="#7e9eaf" fontSize="9">
          {yMax.toFixed(2)}
        </text>
        <text x="200" y="154" fill="#7e9eaf" fontSize="10">
          {xKey}
        </text>
      </svg>
    </div>
  );
}
export default function ResearchPanel({ state, onRecord, onError }) {
  const [kind, setKind] = useState("rare"),
    [input, setInput] = useState(
      JSON.stringify(researchExamples.rare, null, 2),
    ),
    [result, setResult] = useState(null),
    [busy, setBusy] = useState(false),
    [artifacts, setArtifacts] = useState([]),
    [showPlots, setShowPlots] = useState(false);
  useEffect(() => {
    api("/research/artifacts")
      .then(setArtifacts)
      .catch((e) => onError(e.message));
  }, []);
  async function run() {
    setBusy(true);
    setResult(null);
    try {
      const data = JSON.parse(input),
        r = await api("/research/" + kind, data);
      setResult(r);
      await onRecord("research", { kind, input: data, result: r });
      setArtifacts(await api("/research/artifacts"));
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const prefix = kind === "tissue" ? "tissue" : kind,
    files = artifacts.filter((a) => a.name.startsWith(prefix)),
    metrics = result?.metrics || result;
  return (
    <section className="optimization">
      <div className="section-title">
        <div>
          <span className="eyebrow">REPRODUCIBLE GENETICS RESEARCH</span>
          <h2>Research prototypes</h2>
          <p>
            Run the models, inspect assumptions, and compare measured simulation
            results.
          </p>
        </div>
        <span className="chip">
          <FlaskConical size={14} />
          Python · Pyomo · HiGHS
        </span>
      </div>
      <div className="tool-strip">
        {researchProjects.map(([id, name]) => (
          <button
            key={id}
            className={kind === id ? "active" : ""}
            onClick={() => {
              setKind(id);
              setInput(JSON.stringify(researchExamples[id], null, 2));
              setResult(null);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="assumption">
        These are experimental research prototypes. Example data and benchmark
        cohorts are simulated and labelled as such. No clinical validity is
        claimed. The standalone Python package includes experiment runners,
        tests, mathematical formulations, sensitivity analysis, CSV results and
        publication figures.
      </p>
      <div className="studio-grid">
        <div className="studio-input">
          <div className="panel-header">
            <h3>{researchProjects.find((p) => p[0] === kind)[1]}</h3>
            <button
              onClick={() =>
                setInput(JSON.stringify(researchExamples[kind], null, 2))
              }
            >
              Reset example
            </button>
          </div>
          <p>{researchProjects.find((p) => p[0] === kind)[2]}</p>
          <div className="inline-actions">
            <label className="button">
              Import JSON
              <input
                type="file"
                accept=".json"
                hidden
                onChange={async (e) => {
                  try {
                    const text = await e.target.files[0].text();
                    JSON.parse(text);
                    setInput(text);
                  } catch (e) {
                    onError(e.message);
                  }
                }}
              />
            </label>
            <button onClick={() => download(kind + "-input.json", input)}>
              Export input
            </button>
          </div>
          <label className="field-label" htmlFor="research-input">
            Input configuration & model assumptions
          </label>
          <textarea
            id="research-input"
            className="json-editor"
            spellCheck="false"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button className="primary run-solver" onClick={run} disabled={busy}>
            {busy ? <Loader2 size={15} className="spin" /> : <Play size={15} />}{" "}
            {busy ? "Running research model…" : "Run research model"}
          </button>
          <small>
            Uses a separate Python process. Large cohort sweeps are available
            through the standalone command-line runner.
          </small>
        </div>
        <div className="studio-output">
          <div className="panel-header">
            <h3>Results</h3>
            {result && (
              <button
                onClick={() =>
                  download(
                    kind + "-result.json",
                    JSON.stringify(result, null, 2),
                  )
                }
              >
                <Download size={15} />
              </button>
            )}
          </div>
          {!result ? (
            <div className="empty-solution">
              <LineChart size={38} />
              <h3>
                {busy
                  ? "Computing the experiment"
                  : "Ready to test a hypothesis"}
              </h3>
              <p>
                Results include actual metrics, allocations or designs, and
                model provenance.
              </p>
            </div>
          ) : (
            <>
              <div className="solver-status">
                <CheckCircle2 size={18} />
                <div>
                  <strong>
                    {result.status || metrics.status || "Complete"}
                  </strong>
                  <span>
                    {result.method || metrics.policy || "Simulation model"} ·{" "}
                    {result.data_source ||
                      metrics.data_source ||
                      "Research input"}
                  </span>
                </div>
              </div>
              <div className="research-metrics">
                {Object.entries(metrics)
                  .filter(
                    ([k, v]) =>
                      ["number", "string"].includes(typeof v) &&
                      ![
                        "policy",
                        "status",
                        "method",
                        "data_source",
                        "explanation",
                      ].includes(k),
                  )
                  .slice(0, 20)
                  .map(([k, v]) => (
                    <div key={k}>
                      <span>{k.replaceAll("_", " ")}</span>
                      <strong>{format(v)}</strong>
                    </div>
                  ))}
              </div>
              {result.explanation && (
                <p className="assumption">{result.explanation}</p>
              )}
              {result.per_gene &&
                Object.entries(result.per_gene).map(([gene, p]) => (
                  <div className="ancestry-row" key={gene}>
                    <span>{gene}</span>
                    <strong>
                      {(p * 100).toFixed(1)}% detection probability
                    </strong>
                    <div style={{ width: p * 100 + "%" }} />
                  </div>
                ))}
              {result.monthly && (
                <LinePlot
                  rows={result.monthly}
                  xKey="month"
                  yKey="expected_benefit"
                  label="Expected diagnostic benefit by month"
                />
              )}
              {result.trace && (
                <LinePlot
                  rows={result.trace}
                  xKey="time"
                  yKey="correct_posterior"
                  label="Posterior probability of the correct SV"
                />
              )}
              {[
                "selected",
                "groups",
                "breakpoint_coverage",
                "allocations",
                "reads",
              ]
                .filter((k) => result[k])
                .map((k) => (
                  <details key={k}>
                    <summary>{k.replaceAll("_", " ")}</summary>
                    <pre>{JSON.stringify(result[k], null, 2)}</pre>
                  </details>
                ))}
              <details>
                <summary>Full run output</summary>
                <pre>{JSON.stringify(result, null, 2)}</pre>
              </details>
            </>
          )}
        </div>
      </div>
      <section className="benchmark-section">
        <div className="panel-header">
          <h2>Benchmark artifacts</h2>
          <button onClick={() => setShowPlots(!showPlots)}>
            {showPlots ? "Hide figures" : "Preview figures"}
          </button>
        </div>
        <p>
          Generated by the reproducible experiment runners. CSVs preserve
          individual configurations, seeds and measured outcomes.
        </p>
        <div className="artifact-links">
          {files.map((file) => (
            <a
              className="button"
              key={file.name}
              href={file.url}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={12} />
              {file.name}
            </a>
          ))}
        </div>
        {showPlots && (
          <div className="benchmark-figures">
            {files
              .filter((f) => f.name.endsWith(".png"))
              .slice(0, 12)
              .map((file) => (
                <figure key={file.name}>
                  <img src={file.url} alt={file.name.replaceAll("_", " ")} />
                  <figcaption>{file.name}</figcaption>
                </figure>
              ))}
          </div>
        )}
      </section>
      <div className="saved-analyses">
        <h3>Saved research runs</h3>
        {(state.researchRuns || [])
          .slice()
          .reverse()
          .map((r) => (
            <button
              key={r.id}
              onClick={() => {
                setKind(r.kind);
                setInput(JSON.stringify(r.input, null, 2));
                setResult(r.result);
              }}
            >
              {researchProjects.find((p) => p[0] === r.kind)?.[1]}
              <span>{r.result.status || "Complete"}</span>
            </button>
          ))}
      </div>
    </section>
  );
}
