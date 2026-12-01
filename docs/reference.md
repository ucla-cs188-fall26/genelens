# BioLens reference

The [Blender-inspired workspace guide](../problems/blender-workspace/README.md) describes the immersive viewport, dynamic menus, genomic context, and both annotation tools. The [feature sanity check](../problems/blender-workspace/sanity-check.md) documents correctness fixes and scientific limitations.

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

Production runs at http://127.0.0.1:3001. Set `HOST`, `PORT`, `PUBLIC_ORIGIN` (or `PUBLIC_ORIGIN=*` to accept any origin), and `COOKIE_SECURE=1` when serving behind HTTPS. Persistent data is written to `data/`; `BIOLENS_DATA` changes that location. Run one server process per data directory. Back up the data directory, including model adapters.

Persistence loads an existing `workspaces.json` as a legacy baseline and saves changed
workspaces atomically under `workspace-shards/`, with accounts/sessions in `auth.json`.
The legacy file is preserved, not rewritten on each navigation. Back up the **entire
data directory**: `workspaces.json` alone no longer contains all recent changes.
Restart the API server after upgrading; do not run old and new versions against the
same data directory or downgrade without exporting the current workspaces first.

Base pairs load from a local UCSC `.2bit` genome file when one is present, in
milliseconds instead of a UCSC round trip; without one they come from the UCSC API.
To add hg38 (835 MB), download and verify it into the data directory:

```bash
mkdir -p data/genomes && cd data/genomes
curl -O https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/hg38.2bit
curl -s https://hgdownload.soe.ucsc.edu/goldenPath/hg38/bigZips/md5sum.txt | grep ' hg38.2bit$' | md5sum -c -
```

Other assemblies work the same way (`data/genomes/<assembly>.2bit`); the server picks
up a new file within a minute, with no restart.

Annotation tables can be served locally the same way. Download the default hg38
tracks, genes (`ncbiRefSeqCurated`, 4.8 MB) and conservation (`phastCons100way`,
79 MB), with:

```bash
node server/download-annotations.js hg38 ncbiRefSeqCurated phastCons100way
```

This writes `data/annotations/hg38/` and records the table metadata UCSC's API reports.
A table is installed only if sample windows match the live API exactly. Row tables
(genes, intervals) are served whole from the dump. For "wig" signal tables such as
conservation only the index is stored; the per-base values (2.9 GB for
`phastCons100way`) are read on demand with HTTP range requests from UCSC's download
server, about 0.2 s per uncached view instead of rate-limited API calls. Signal indexes
load in the background at startup (about 7 s); the API answers until they are ready,
and whenever a range read fails. Tables without a local copy still come from the UCSC
API, cached for 30 days.

Most of UCSC's catalog (bigWig and bigBed tracks, including gene predictions,
dbSNP, peaks and bar charts) needs no download: the server reads only the blocks a
view needs straight from UCSC's download server, using each file's own index, in
about 0.2 s uncached and milliseconds once cached. The first view of such a track
still uses the API; the server then reads the same window from the file and switches
the track over only if the result is identical. Tracks whose files are not published
on the download server, or that do not match, stay on the API (rechecked weekly).
Decisions are kept in `data/cache/big-tracks.json`; delete it to recheck everything.

New workspaces show genes and conservation without enabling anything. The default
conservation track loads at base-pair zoom only, since per-base values at gene zoom
are tens of MB per tile; add it from the track catalog to load it at every zoom, or
hide it with the Conservation toggle under Annotation Layers.

## Workspace

### Version 4 layouts and automation

Use the **Studio / Immersive** switch in the main toolbar (also available in View
and the Ctrl+K command menu). Both layouts use the same document, camera, editors,
history, jobs and collaboration connection. Existing users start in Studio; new
users start in Immersive. Dock height, open panels and pinned cards are saved
separately on this device. Switching waits for an active gesture or text composition.

Browsing another locus now keeps the editable construct intact. Opening reference
DNA for editing is an explicit action and creates a separate construct when needed.
Enabled evidence sources persist while panning; their coverage, failures, source
metadata and optional signal-scale locks are available under evidence status.
Multi-record FASTA imports create separate constructs and retain ambiguity codes.

Open **Tools > Automatic local context** for live statistics, declared motif collections,
optional ORF/guide/primer candidates and supported transcript/edit interpretation.
These are bounded local predictions, not experimental evidence or genome-wide
specificity checks. Imported position-frequency matrices require collection and
version metadata. Unsupported genetic codes, incomplete CDS and missing reference
coverage remain explicitly unresolved; no significance p-values are inferred.
Profile scans expose background probabilities and threshold overrides. Saved hits
retain collection/scoring provenance and a SHA-256 identity for their source sequence.

Tool fields distinguish linked defaults from your overrides. Executed analyses
retain their original inputs, outputs and source identity; exporting an old run
does not substitute the current input editor. Job status continues after closing
a panel. Saved tool drafts are private to this device; durable scientific run
records live with the workspace. Check the recovery warning if browser storage
is unavailable or a field exceeds the 256 KB local limit.
Sequence-producing runs show a proposal comparison. Apply is explicit and requires
the original compatible whole construct; stale or spliced-CDS candidates can instead
open in a separate construct. Known motif and primer results appear in viewer tracks.

External scientific submissions remain explicit by default. Optional computation
policies are scoped to user, action, provider and exact input, with expiry and
run/concurrency limits. They do not grant permission to apply DNA proposals.
Ambiguous submission outcomes block duplicate requests instead of silently
resubmitting. Replay does not start new scientific jobs.

Implementation coverage and outstanding validation are recorded in
`problems/v4/acceptance-audit.txt`. Remote providers and performance/usability
targets require separate validation with the intended hardware and services.

### Core interactions

- Search genes or `chr17:7668921-7669220`; displayed coordinates are 1-based, while edit ranges and API ranges are 0-based / end-exclusive.
- The nearly full-window 3D editor has compact workspace tabs, a tool shelf, right-click actions, and optional properties/tool panels. The **2D tracks** button opens companion sequence tracks. Gene view frames annotated transcript/exon structure; chromosome regions use distinct gene-identity colors. Detailed DNA requests are limited to 100,000 bases, while annotation-only chromosome summaries retain wide-zoom genomic context without downloading full genomes.
- Toggle UCSC gene, histone-acetylation, methylation and conservation tracks, or add another track from the assembly catalog. Features include original UCSC metadata and outbound browser links. Probe-site tracks mark assay locations, not measured methylation percentages. Missing tracks and empty intervals are distinguished.
- Edit the open sequence anywhere, insert or delete ranges, annotate it, import FASTA/DNA, or start with an empty custom sequence. Browsing a different streamed interval does not replace your edits until you explicitly open it for editing.
- **Select DNA** snaps multi-base ranges while dragging. **Free-form annotation** draws viewport ink and supports double-click text notes without snapping. Viewport notes are not base-coordinate annotations. Annotated sequence/locus snapshots are retained across navigation and restored only for identical DNA at the same locus.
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

The Training workspace includes a pretrained playground: choose **Chat (Instruct)** or **Base completion**, enter a prompt, and click **Run pretrained model**. No training or adapter is required. These tiny local models can produce weak or repetitive answers; they are not validated biological assistants. The first use downloads the selected model; cold startup can take minutes (the cached base-model CUDA smoke test took about 104 seconds). Inference runs in the Python backend, not inside the browser.

The inverse design lab also fine-tunes the existing `HuggingFaceTB/SmolLM2-135M` causal language model using PyTorch, Transformers and PEFT LoRA adapters. Both pretrained inference and fine-tuning use the separate Python runtime:

```powershell
py -3.13 -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -r ml/requirements.txt
```

On Linux/macOS use `python3 -m venv .venv` and `.venv/bin/pip install -r ml/requirements.txt`. `BIOLENS_PYTHON` can point to an existing interpreter. The first run downloads the pretrained checkpoint; CUDA is used when available, otherwise CPU. The browser displays actual training steps, losses, held-out loss/perplexity and downloadable adapters, configuration, dataset and metrics. Inference applies the trained adapter and constrains output tokens to DNA. Training and generation are recorded in workspace history.

The included synthetic restriction-site / peptide-encoding examples verify the software workflow. They do not establish novel functional DNA design capability. Supply curated function/DNA pairs and an independent validation set for the intended task. Generated candidates are unverified until their sequence and biological function are assessed. Sequences exceeding the model context limit are rejected rather than silently truncated.

## Research projects from `problems/`

For AlphaFold Database lookups, native AlphaFold3 input export and connecting a full GPU job backend, see the [AlphaFold integration guide](../problems/alphafold/README.md). Database lookup is not new inference; backend credentials stay on the BioLens server.

All three projects have standalone implementations and a browser **Research prototypes** panel: rare-disease reanalysis scheduling, joint tissue/RNA-sequencing depth design, and adaptive nanopore structural-variant sampling. See [the research guide](../research/README.md) for installation, mathematical reports, benchmark reproduction, synthetic-data provenance, tests and generated CSV/PNG/PDF artifacts.

Actual GPU function-to-DNA verification metrics are in [artifacts/function-dna-metrics.json](../artifacts/function-dna-metrics.json). A 100-step run reduced training loss from 5.0864 to 0.0863 but held-out loss remained 5.4465; its EcoRI output reproduced a training sequence. This establishes a functioning training/inference pipeline, not general functional sequence design. The shorter default is not claimed to solve overfitting.

## Verification commands

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

Tests cover model constraints, 10,000 guides / 500 genes, a 200-person sequencing design, server permissions, two-user WebSockets, concurrent edit conflicts, rollback, password hashing and durable server restart. Browser tests use live UCSC, edit and annotate DNA, collaborate across contexts, restore/replay history, run solvers, register an account and capture desktop/mobile screenshots in `artifacts/`. UCSC integration depends on upstream availability.

The [requirement audit](../artifacts/verification.md) maps the full specification and research deliverables to their evidence. [Native GPU measurements](../artifacts/zoom-performance-native.json) record two optimized Intel Iris Xe runs (17–18 ms average animation interval), with explicit measurement limitations. Software-rendered measurements are separate. Dense signal tracks use labelled maximum-value display bins, retaining source features for inspection; categorical feature overflow is explicitly accessible rather than silently discarded.

Model checkpoints and user data are excluded from Git. No API keys are needed for UCSC or the public pretrained model.
