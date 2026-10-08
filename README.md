# BioLens

The [3D-first workspace guide](problems/3d-workspace/README.md) describes chromosome/genome navigation, direct typing, drag annotations, and measured loading/zoom improvements.

React / React Three Fiber genome workbench with live UCSC data, sequence editing, event replay, collaborative workspaces, HiGHS optimization and function-to-DNA language-model fine-tuning.

## Run

Requires Node.js 20.19+ or 22+.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. The API listens on port 3001. A guest workspace is created automatically; register to keep it under a named account. Reference DNA and tracks come from UCSC, so the initial uncached request needs network access. Repeated requests use the disk and memory cache.

```sh
npm run build
npm start
```

Production runs at http://127.0.0.1:3001. Set `HOST`, `PORT`, `PUBLIC_ORIGIN`, and `COOKIE_SECURE=1` when serving behind HTTPS. Persistent data is written to `data/`; `BIOLENS_DATA` changes that location. Run one server process per data directory. Back up the data directory, including model adapters.

## Workspace

- Search genes or `chr17:7668921-7669220`; displayed coordinates are 1-based, while edit ranges and API ranges are 0-based / end-exclusive.
- Zoom from labelled complementary bases to the helix, gene-scale structure, a whole-chromosome coordinate schematic, or selectable chromosomes in the genome overview. The 3D canvas is the centerpiece; direct typing and optional 2D tracks sit below it, with tools in side drawers. Detailed DNA requests are limited to 100,000 bases; chromosome overview does not download entire genomes.
- Toggle UCSC gene, histone-acetylation, methylation and conservation tracks, or add another track from the assembly catalog. Features include original UCSC metadata and outbound browser links. Probe-site tracks mark assay locations, not measured methylation percentages. Missing tracks and empty intervals are distinguished.
- Edit the open sequence anywhere, insert or delete ranges, annotate it, import FASTA/DNA, or start with an empty custom sequence. Browsing a different streamed interval does not replace your edits until you explicitly open it for editing.
- Version history stores actions, authors and timestamps. Replay uses original inter-action timing (or selectable accelerated playback); diffs show additions and deletions; restoring creates a new revision.
- Share an invitation to collaborate. Authenticated WebSocket clients receive edits and named cursors. Nonoverlapping concurrent edits rebase; overlapping edits are rejected with the current revision for review.
- Export sequence FASTA, full workspace JSON, solver inputs, solutions and language-model artifacts.

## Optimization studio

All models accept editable / importable JSON, return their method and assumptions, and save runs to history. Examples are in `shared/examples.js`. HiGHS runs in a worker thread, with a 25-second solve limit. A time-limited incumbent is validated against bounds, integrality and every model constraint before being reported feasible; optimality is only claimed for an optimal solver result.

| Tool | Method and constraints |
| --- | --- |
| CRISPR selection / minimal set / multiplex | Binary MILP: target-specific guide coverage, GC, PAM, risk, motif filters, spacing, conflicts, shared off-targets, guide budget; efficiency/risk/count objective or minimum guide count |
| Population-aware CRISPR | Minimum library with weighted cohort coverage (default 99%), minimum predicted efficiency, person-specific sequence/PAM compatibility and all required gene coverage |
| Primer / multiplex PCR | Candidate generation, Tm/GC/amplicon bounds, complement-based dimer filtering, target coverage/cost and pool assignment with incompatibility constraints |
| Codon optimization | Exact dynamic programming over synonymous codons, GC count and forbidden-motif suffix states; preserves amino-acid sequence |
| Assembly | Exact shortest-superstring subset DP over an overlap graph (up to 16 supplied, oriented reads) |
| Haplotype assembly | Minimum weighted error correction MILP for 2–4 haplotypes and biallelic reads |
| Breeding | Seeded stochastic beam search, exact linked-meiosis genotype probabilities, generation/cross/expected-offspring/probability objective; no global-optimality claim |
| Knockout | Minimum-cost MILP satisfying Boolean AND/OR pathway phenotype constraints |
| Metabolic engineering | Flux-balance LP: steady-state stoichiometry, reaction bounds and product objective |
| Sequencing strategy | Multiple-choice budget MILP with one depth per individual, existing quality, weighted variant information and relatedness constraints |
| Variant panel | Minimum-cost SNP set distinguishing every sample pair; missing-data and linkage constraints |
| Regulatory intervention | Time-indexed MILP with threshold-network dynamics, clamps, intervention costs and desired expression |
| Motifs / ancestry | Two-strand IUPAC scan; supplied-marker reference-population likelihoods under independent-marker / Hardy–Weinberg assumptions |

Generated guide scores assess only local sequence heuristics and local uniqueness, not validated genome-wide editing efficiency or off-target risk. Import measured or externally predicted scores for substantive design. Ancestry likelihoods are not admixture percentages. The studio exposes model assumptions and limits beside every result.

## Function-to-DNA training

The inverse design lab fine-tunes the existing `HuggingFaceTB/SmolLM2-135M` causal language model using PyTorch, Transformers and PEFT LoRA adapters. Install the separate Python runtime:

```powershell
py -3.13 -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
```

On Linux/macOS use `python3 -m venv .venv` and `.venv/bin/pip install -r ml/requirements.txt`. `BIOLENS_PYTHON` can point to an existing interpreter. The first run downloads the pretrained checkpoint; CUDA is used when available, otherwise CPU. The browser displays actual training steps, losses, held-out loss/perplexity and downloadable adapters, configuration, dataset and metrics. Inference applies the trained adapter and constrains output tokens to DNA. Training and generation are recorded in workspace history.

The included synthetic restriction-site / peptide-encoding examples verify the software workflow. They do not establish novel functional DNA design capability. Supply curated function/DNA pairs and an independent validation set for the intended task. Generated candidates are unverified until their sequence and biological function are assessed. Sequences exceeding the model context limit are rejected rather than silently truncated.

## Research projects from `problems/`

For AlphaFold Database lookups, native AlphaFold3 input export and connecting a full GPU job backend, see the [AlphaFold integration guide](problems/alphafold/README.md). Database lookup is not new inference; backend credentials stay on the BioLens server.

All three projects have standalone implementations and a browser **Research prototypes** panel: rare-disease reanalysis scheduling, joint tissue/RNA-sequencing depth design, and adaptive nanopore structural-variant sampling. See [the research guide](research/README.md) for installation, mathematical reports, benchmark reproduction, synthetic-data provenance, tests and generated CSV/PNG/PDF artifacts.

Actual GPU function-to-DNA verification metrics are in [artifacts/function-dna-metrics.json](artifacts/function-dna-metrics.json). A 100-step run reduced training loss from 5.0864 to 0.0863 but held-out loss remained 5.4465; its EcoRI output reproduced a training sequence. This establishes a functioning training/inference pipeline, not general functional sequence design. The shorter default is not claimed to solve overfitting.

## Verification commands

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

Tests cover model constraints, 10,000 guides / 500 genes, a 200-person sequencing design, server permissions, two-user WebSockets, concurrent edit conflicts, rollback, password hashing and durable server restart. Browser tests use live UCSC, edit and annotate DNA, collaborate across contexts, restore/replay history, run solvers, register an account and capture desktop/mobile screenshots in `artifacts/`. UCSC integration depends on upstream availability.

The [requirement audit](artifacts/verification.md) maps the full specification and research deliverables to their evidence. [Native GPU measurements](artifacts/zoom-performance-native.json) record two optimized Intel Iris Xe runs (17–18 ms average animation interval), with explicit measurement limitations. Software-rendered measurements are separate. Dense signal tracks use labelled maximum-value display bins, retaining source features for inspection; categorical feature overflow is explicitly accessible rather than silently discarded.

Model checkpoints and user data are excluded from Git. No API keys are needed for UCSC or the public pretrained model.
