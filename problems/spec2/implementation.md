# Spec 2 implementation

Source: `specs/spec2.txt`. Branch: `feature/spec2-implementation`, based on the immersive workspace branch. This document records implementation and evidence separately; it is not a declaration that every proposed release gate has passed.

## Implemented foundations

- `specs/spec3.txt` supersedes the earlier implicit-zoom and density-limited highlight rules. Ordinary scene clicks/tool selection preserve zoom; Ctrl-click explicitly zooms. Base/helix/gene selection works at coarse density; chromosome/genome rods support one-chromosome reference highlights. Sequence-level held selection supports wheel zoom and left+right-button panning, committing only on left release. Reference anchors retain assembly/contig identity across edits and region loads, with domain-aware 2D rendering and BED export.
- Multiscale navigation limits: a chromosome/genome drag remains scoped to its starting rod. Right-button chord panning is implemented for sequence/helix/gene range drags, not broad rod drags. A semantic-stage unmount cancels an active drag; continuity across stage changes is not claimed. Coarse pointer selection rounds to integer bounds but does not imply single-base visual precision.
- Spec3 verification: 157 unit/API tests pass; eight new native-production browser scenarios have passing evidence across the combined run and targeted capture-fix retry. Three existing base editing, exact pin, and endpoint/sketch regressions also pass. The first gene test needed a label-locator correction, and the combined run exposed a real capture-loss cancellation during a two-button drag, fixed and verified with intermediate preview assertions. Final production build passed in 14.76 seconds. This does not establish every V3 acceptance scenario or cross-device pointer behavior.
- Horizontal camera panning now advances the genomic window on either strand and recenters the scene, with buffered reference tile loading before the visible edge is reached. Project DNA/edits remain authoritative within the opened interval; custom sequences stop at their real ends. Orbit rotation remains independent. Five mocked browser regressions cover buffered loading, real mouse drags on both strands, custom bounds/rotation, and retained conflicting drafts; unavailable upstream sequence can still require a loading wait.
- Canonical zero-based, half-open interval and boundary identities; IUPAC DNA and reverse-complement input; persistent sequence segments with separate reference mapping.
- Annotation affinity, retained deleted targets, split mappings, explicit reanchoring, lifecycle operations, vector locus sketches, and separate view sketches.
- Authored inverse operations, grouped typing undo/redo, explicit overlapping-edit proposals and resolution history, viewer/editor roles, editable copies, separate document/presentation indexes, and periodic snapshots.
- Named version bookmarks persist with validated history targets. Restoring a prior version first opens a non-mutating preview; confirmation records a new restore event rather than deleting later history.
- Native local sequence lens, conventional editor using the same range and strand, bulk-edit preview, draft recovery on failed saves, exact coordinate alternatives, and keyboard feature inspection.
- Scene gesture ownership, base-density precision threshold, snapped boundary preview, pin drag/click, locus-plane sketch capture, anchored record cards, reverse display, and graphics-loss conventional access. Endpoint handles, explicit overlap choices, two expanded comparison cards with a bounded stack, Face sketch to view, and whole-sketch erasure are available.
- Scene evidence defaults to one active layer plus two context layers. Additional enabled layers remain labeled summaries and can explicitly expand. Compatible declared units/kind/transformation share quantitative scales; unknown units remain explicitly independent. Additional lane expansion is local scene presentation state, not a persisted workspace preference.
- Discoverable track compatibility catalog, supported gene/interval/signal families, signed signal baseline, missing-value gaps, stable record IDs, provenance, central request pacing, deduplication, backoff, and explicit partial data.
- FASTA, BED, GFF3/GTF interval and project import previews; FASTA/BED export; project history validation and regenerated inverse metadata on import.
- BED annotation export maps stable surviving fragments to reference coordinates, preserving replacement gaps. Inserted or custom annotations use an explicitly named project contig with local coordinates. VCF export represents a verified linear reference window as one complex allele; it does not infer genotypes or decompose linked changes into independent calls.
- Immutable analysis input manifests with content hashes, independent execution/freshness state, stale proposal gates, original-input exports, cancellable research jobs, and explicitly synthetic Nanopore scene publication.
- Compact save acknowledgements preserve structural sharing, while complete presentation comparison prevents an older acknowledgement from overwriting newer pinned cards or layout. The saved indicator waits for pending actions and dirty presentation state. Superseded gene loads cannot overwrite a newer chromosome navigation.

## Acceptance evidence

### Camera jitter and saved-state audit

Right-held vertical panning at gene scale reproduced a roughly 51-pixel label snap when late evidence changed framing extent. Camera framing now defers to live controls during a gesture; explicit semantic-level changes reset gesture ownership. A second regression found a roughly 214-pixel reload jump because framing restored the camera before OrbitControls had its target reference. Framing now runs after controls mount. The mocked native-production camera test verifies late evidence/stale acknowledgements, monotonic diagonal movement, and saved pose restoration within 3 pixels. No user workspace mutations were required by these tests.

A read-only audit of the running store found no invalid coordinate/view values, sequence alphabets, segment lengths, project anchors, or event/revision counts in 271 workspaces. Browsing away from the opened working copy is valid; Home / View → Frame opened DNA returns without resetting edits. A separate unresolved performance concern is whole-store synchronous serialization: the roughly 145 MB store took about 716 ms to stringify in one local measurement. This can delay saves/API responses; it is not evidence of corrupt data and does not justify deleting workspaces. Persistence optimization remains separate from the camera fixes.

Automated evidence is being accumulated against A01–A20. Exact-coordinate tests cover reverse insertion (`AACG` to `AAGTCG`), endpoint affinity, equal and unequal replacements, deleted targets, split reference exons, and safe undo around another actor's edit. Isolated API tests cover preserved conflict proposals, explicit resolution, read-only roles and copies, stale pin rejection, and project roundtrips with pins, sketches and undo history.

Browser acceptance uses explicit synthetic custom sequences so it can test interaction independently of upstream availability. Real UCSC behavior is separately checked by bounded adapter tests. Screenshots and browser results will be recorded after the final integration run.

### A01–A20 evidence map

This table identifies existing checks, not a blanket pass result. A passing individual test establishes only its named scenario; final run results and remaining manual checks must be recorded separately.

| Gate | Existing automated evidence | Coverage boundary / remaining verification |
| --- | --- | --- |
| A01 Fresh workspace | `tests/demonstration.test.js`, `tests/demonstration-routes.test.js`, `e2e/scene-workspace.spec.js` | Offline bundled reference integrity and shell composition; final source-date presentation and control occlusion measurement remain separate checks. |
| A02 Ambiguous search | `e2e/workspace.spec.js`, UCSC search adapter | Existing search navigation; exhaustive ambiguous gene/transcript keyboard choice scenario is not established by adapter tests. |
| A03 Zoom/rotate identity | `tests/coordinate-model.test.js`, `e2e/spec2-immersive.spec.js`, `e2e/replay.spec.js` | Canonical identities, retained sketches and pointer-centered genomic zoom; every semantic transition requires explicit visual verification. |
| A04 Supported evidence inspection | `tests/evidence-import.test.js`, `tests/track-projection.test.js`, `e2e/spec2-immersive.spec.js`, `e2e/genomic-context.spec.js` | Exact raw fields, signed signal and scene cards; specialized unsupported families are outside claimed support. Gene and sequence modes now provide paginated overflow record choices with spatial focus and retain selected records within bounded geometry. Exhaustive keyboard traversal of every overflow page is not yet an automated acceptance scenario. |
| A05 Boundary pin | `tests/coordinate-model.test.js`, `e2e/spec2-immersive.spec.js` | Numeric endpoints, snapped mouse boundaries and stable affinity. Verify all drag/click/key alternatives against the same target. |
| A06 Exact interval | `e2e/scene-selection.spec.js`, `e2e/spec2-immersive.spec.js`, `tests/coordinate-model.test.js` | Actual mesh drag and endpoint handles; both presentations share the interval model. |
| A07 Both-strand editing | `tests/coordinate-model.test.js`, `e2e/spec2-immersive.spec.js`, `e2e/inline-editor.spec.js` | Reverse-complement insertion, replacements, deletion and undo; complete keyboard/browser matrix remains broader than unit coverage. |
| A08 Gesture lock under overlap | `e2e/spec2-immersive.spec.js`, scene gesture controller | Evidence overlap choice is tested; multiple overlapping molecule/strand gesture stress requires its own scenario. |
| A09 Durable sketch | `tests/freeform-annotations.test.js`, `e2e/spec2-immersive.spec.js` | Locus vector sketch survives orbit/reload; separate view sketches retain presentation semantics. |
| A10 Edit annotation mapping | `tests/coordinate-model.test.js`, `tests/gene-annotation.test.js`, `tests/annotation-library.test.js` | Endpoint affinity, deleted targets, replacement gaps, restored segments and reference exon mapping. |
| A11 Conventional dock | `e2e/spec2-immersive.spec.js`, `e2e/replay.spec.js` | Saved dock height and graph zoom; systematic caret/strand/record parity through every layout change remains a dedicated review. |
| A12 Failure / late delivery | `tests/recovery-journal.test.js`, `e2e/spec2-recovery-import.spec.js`, `e2e/streaming-edit-races.spec.js` | Exact queued request replay, retained failed draft and stale-response rejection. Multi-tab offline reconciliation needs additional coverage. |
| A13 Partial/unavailable source | `tests/evidence-broker.test.js`, `tests/chromosome-overview.test.js`, `tests/track-projection.test.js` | Terminal cap, preserved failed layers, signed values and missing gaps. Real throttling is simulated rather than induced against UCSC. |
| A14 Conflicting collaborators | `tests/spec2-server.test.js`, `tests/coordinate-model.test.js` | Preserved proposals, explicit resolution, authorship and role checks in isolated server tests. |
| A15 Safe local undo | `tests/coordinate-model.test.js`, `tests/spec2-server.test.js` | Grouped undo/redo retains another actor's nonoverlapping edits or reports a conflict. |
| A16 Historical replay | `e2e/replay.spec.js`, shared model replay | Historical panel/presence/training state and sampled camera gestures; replay does not submit external jobs. |
| A17 Immutable analysis | `tests/analysis-run.test.js`, `tests/annotation-provenance.test.js`, `tests/research-cancel.test.js` | Input hashes, revision freshness, stale application gates and cancellation; timed edit-during-run browser scenario remains separate. |
| A18 Project roundtrip | `tests/evidence-import.test.js`, `tests/spec2-server.test.js`, `e2e/spec2-recovery-import.spec.js` | Validated history/segments, pins/sketches and import previews; interval export coordinate domains require an explicit export check. |
| A19 Keyboard-only journey | `e2e/spec2-immersive.spec.js`, native sequence lens, coordinate forms | Individual controls have keyboard routes; the uninterrupted end-to-end keyboard-only journey is not yet established by these tests. |
| A20 Graphics failure | `e2e/spec2-immersive.spec.js` | Context-loss screen and conventional access; a device with no WebGL capability is a distinct environment check. |

Performance budgets, the eight-participant study, controlled network timing, ten-minute resource soak and minimum hardware tier remain measurements, not outcomes inferred from this matrix.

### Native-browser validation and performance

The final unit suite passed **148 tests**, and the final production build passed. The first integrated production browser run executed 26 cases: **20 passed, 6 failed (9.5 minutes)**. The failures exposed invisible scene picking targets, stale presentation acknowledgements, and outdated legacy assertions/locators. This initial run is not represented as an all-pass suite.

After corrections, the 14-case targeted production run passed **11 and failed 3 (6.3 minutes)**. Two remaining failures were legacy test assumptions: an upstream reference base was mistaken for editable project DNA, and a presentation save was counted as a DNA edit. The third exposed a real superseded gene-load/chromosome-navigation race. After correcting those assumptions and invalidating obsolete navigation, the final isolated retry passed **all 3 cases (54.8 seconds)**. Thus all 14 targeted scenarios have passing final evidence, but they were not rerun together as a single clean 14-case suite. A short retry that overlapped rebuilding `dist` was discarded because the test server temporarily had no `index.html`.

The final targeted evidence includes real Cas9 mesh hover and anchored-card selection, automatic sequence drag/native editing, boundary pins, endpoint handles, Escape cancellation, saved sketch facing, signed evidence inspection, persistent comparison stacking, light/dock/context-loss behavior, named-version restore preview, collaboration conflict recovery, full workspace editing/account/collaboration, and an acknowledged rapid gene-to-chromosome navigation. The real selection retry reads the opened project's bounds before raycast scanning; it does not synthesize a selection or bypass the scene.

The eight new immersive scenarios and two recovery/import scenarios use explicit synthetic fixtures. Nine of these ten passed in the first production run; the comparison-card case exposed the stale presentation acknowledgement race and passed the final targeted run after its fix. Named-version restore is an additional scenario. Locus-sketch persistence, reverse-complement insertion, failed-save replay, and worker import passed the first production run; the final targeted run did not redundantly rerun those four unchanged scenarios.

The production performance case used Intel Iris Xe via Chromium ANGLE D3D11, at 1440 × 1000. Across 24 wheel events, the measured animation-callback interval averaged **16.6657 ms**, p95/max **16.8 ms**, with **zero intervals above 50 ms**. Sequence response was 15 ms and the separate evidence response 3,134 ms; quiet background requests and page errors were both zero. The first sequence probe took 1,256.6 ms, followed by cached probes of 5.94 and 3.48 ms. Exact observed values are in `benchmark-production.json`.

The final repeat began at the corrected 72-base demonstration zoom and ended at 111 bases, crossing the sequence-detail threshold. It again averaged **16.6657 ms**, with p95 **16.7 ms**, maximum **16.8 ms**, and zero intervals above 50 ms. Sequence/evidence responses in that repeat took **2,253 / 4,398 ms**, demonstrating that source-loading latency varies despite smooth local interaction. The exact repeat is retained in the same JSON file.

These are scheduling measurements, not GPU-presented frame measurements or a universal 60 FPS guarantee. The earlier development-mode sample averaged 46.409 ms during zoom; `benchmark-before.json` retains the rounded run notes. Development/Vite and production differ, so the two runs do **not** constitute a controlled causal before/after optimization comparison. Cold upstream latency, minimum hardware, prolonged memory/resource behavior and every camera interaction remain separate measurements.

Production browser validation is opt-in: build first, then set `BIOLENS_E2E_PRODUCTION=1` and `BIOLENS_NATIVE_GPU=1` before running Playwright. The default development test configuration remains unchanged.

### Cached reference demonstration provenance

`fixtures/hbb-hg38-ucsc.json` stores the public UCSC responses fetched on **2026-10-09 at 01:28 UTC** (8 October local Pacific time). A live assembly-scoped HBB search resolved curated RefSeq **NM_000518.5** to **hg38 chr11:[5225463,5227071)**, minus strand, three exons. The demonstration includes 96 flanking bases on either side, yielding the 1,800-base window **[5225367,5227167)**. It contains the actual reference DNA and all 1,800 returned one-base `phastCons100way` observations.

Provider data dates are **2025-08-13** for curated RefSeq and **2015-05-08** for conservation; these differ intentionally from retrieval time. The fixture preserves response ordering and SHA-256 content hashes. Conservation is predicted evolutionary conservation, not an individual sample measurement. Geometry is explicitly schematic. Source queries and validation notes are in `fixtures/hbb-hg38-source.txt`.

`GET /api/demo` and a trusted `load` event with `{demonstration:true}` use the bundled fixture without upstream requests. The server discards client-supplied replacement sequence/tracks for that load. A missing or invalid fixture produces a separately named **SYNTHETIC**, custom-reference example with no invented biological evidence.

## Declared scope and validation limits

- The spec describes a staged release. Structural rearrangements, ancestry from suitable genotype/reference-panel inputs, and complete UCSC format compatibility remain staged capabilities. Unsupported coordinate schemas remain discoverable and labeled; they are not rendered with guessed semantics.
- GFF3/GTF import preserves exact feature intervals and source attributes. It does not yet assemble every hierarchical transcript representation.
- VCF export requires unambiguous DNA and a verified linear reference mapping. It rejects reversed/rearranged mappings and boundary indels without the required known flank. Indels are padded and shifted within the verified window; repeat normalization that needs additional upstream sequence is rejected. The exported eight-column record has no sample genotype, quality estimate, or implied validation. Padding semantics were checked against the [VCF 4.3 specification](https://samtools.github.io/hts-specs/VCFv4.3.pdf), section 1.6.1.
- BED interval rows with complete reference mapping use reference coordinates. Split surviving annotation fragments remain separate rows. Any interval containing project-only sequence instead uses the explicit `project-<project ID>` contig described in the export header; those rows must not be interpreted as UCSC chromosome positions.
- Synthetic Nanopore geometry is clipped to the published window while original source intervals remain in record details. This display clipping does not claim that the original read or hypothesis ended at the window boundary.
- Genomic geometry is schematic. Simulated Nanopore windows contain explicitly unknown `N` bases and retain their synthetic identity; simulation output is not mapped onto a human assembly.
- Conservative undo conflicts require review when a grouped transaction is interleaved with overlapping newer work.
- Latest screenshots verify opaque local editing cards, readable light-theme geometry/footer and visible dock-safe working DNA. Minor light-theme toolbar/context placement polish remains: the left context/detail labels can overlap a few edge glyphs with a tall dock, though the native editor and its caret remain unobscured.
- The eight-participant usability study, controlled network loading measurements, ten-minute resource soak, and cross-device minimum-tier benchmarks require their named measurements. Unit tests and screenshots do not establish those targets.

## Navigation and editor bug run (8 October 2026)

The chromosome audit reproduced three interaction problems: anchored-card focus
lost the selected chromosome identity, reference-highlight meshes consumed
Ctrl-click navigation, and the tracks scroller covered the streamed-region editing
button. Navigation now retains assembly/chromosome identity, chromosome labels
are accessible buttons, and the editing action is placed inside the dock layout.
An unloaded reference no longer opens an empty editable local lens.

The dock follows the genomic viewport center, independent of camera orientation.
Its editable excerpt remains bounded to 200 bases; active typing, pending saves,
bulk previews and recovered drafts retain their window/caret. Reverse-strand
headings use canonical genomic bounds. Reference-only browsing shows a separate
read-only excerpt and requires explicit opening before editing.
The boundary audit additionally reproduced and fixed empty custom DNA becoming
uneditable, and the dock hiding opened DNA merely because the wider viewport
included reference flanks. Editor availability now follows the viewport center
within the half-open working-sequence interval; custom projects remain editable.

Reset to head-on view is available in the viewport toolbar and View menu. It
clears camera pose and rotation, preserving locus, zoom and strand. Home / Frame
opened DNA remains the separate return-to-working-sequence command. Selecting
the base-snapped annotation tool no longer implicitly frames or zooms the DNA.

Complete browser runs use a fresh temporary `BIOLENS_DATA` directory and an
explicit `BIOLENS_E2E_PORT` with production mode. The explicit-port configuration
refuses to reuse an existing server. The user's running port-3001 process and
saved database are not reset or used for write-heavy suite fixtures.

Final evidence: production build passed; **161/161 JavaScript tests**, **56/56
Python tests**, and the complete **53/53 browser tests** passed. The browser run
took 242.17 seconds with zero skipped, flaky or unexpected cases. This was one
clean full run after corrections, not an aggregate of selective retries. The
preceding 50-case run had 48 passes and two test-fixture/locator failures: a dock
startup toggle race and a text locator matching both hidden and visible stream
notices. Both checks retain their actual visible interaction assertions. Separate
pre-fix regressions reproduced both editor boundary bugs before their correction.

The final performance case used Intel Iris Xe / ANGLE D3D11: mean animation
callback interval 16.6663 ms, maximum 16.8 ms, zero intervals above 50 ms and zero
page errors. Sequence loading took 124 ms and live evidence loading 4,676 ms;
warm sequence requests took 4.49–6.42 ms. These are callback/load measurements,
not GPU-presented FPS or a guarantee for other machines. The earlier identified
large-database synchronous save cost remains a separate performance limitation;
this run neither resets that database nor claims to remove its save hitch.

Python validation command: `.\\.venv\\Scripts\\python.exe -m pytest research/tests -q`.
Browser validation: `npm run build`, then `BIOLENS_E2E_PRODUCTION=1`,
`BIOLENS_NATIVE_GPU=1`, `BIOLENS_E2E_PORT=3107` and a fresh temporary
`BIOLENS_DATA` directory before `npx playwright test`. The test-owned server is
stopped when the suite finishes. Live UCSC paths and local research models are
covered; configured external AF3/LLM deployments and cross-device benchmarks
remain separate integration/environment checks.

## Chromosome-switch latency correction (8 October 2026)

The prior correctness suite did not establish switch latency against the user's
large database. The blocking path was the action queue followed by separate load
and view acknowledgements; each acknowledgement waited for serialization and disk
persistence of the entire database. Cold chromosome metadata could add a network
wait. This identifies the blocking mechanisms, not a trace assigning every
millisecond of the reported seven-second interaction.

Navigation now presents a target chromosome preview before the save response,
and loads annotations independently. DNA/annotation changes are disabled while
that preview is unacknowledged. A load carries its validated initial view in one
event; superseded queued navigation is skipped, existing queued edits retained,
and failures restore the latest acknowledged workspace. Rapid navigation keeps
the latest destination visible instead of letting an older response replace it.

Persistence writes only explicitly changed workspace shards or authentication
metadata. Shards use flushed temporary writes followed by atomic rename; saves
are not acknowledged before persistence. Startup overlays these files onto the
untouched legacy database. Backups must include the entire data directory, and
the API must be restarted after this upgrade. Startup still reads the legacy
baseline once; a single unusually large active workspace still has a proportional
serialization cost.

The read-only source benchmark in `navigation-save-benchmark.json` used a
146,566,114-byte snapshot with 275 workspaces and an 814,995-byte active workspace.
Three full serializations took 783.37 / 739.13 / 1,236.20 ms, excluding disk I/O.
Three scoped, flushed saves into a fresh temporary directory took 31.67 / 22.38 /
57.14 ms. Reproduce with `node problems/spec2/benchmark-navigation-store.mjs`.
These are local storage measurements, not promised browser timings or a controlled
cross-hardware benchmark. No user database was rewritten by this measurement.

## Interaction workflow audit (8 October 2026)

The expanded audit reproduced ordinary reference-DNA dragging failing because
picking was restricted to opened working DNA except in explicit Highlight mode.
Ordinary reference selection is now transient and reference-anchored, with no
implicit edit, annotation or zoom. Angled-camera picking starts at visible DNA
geometry and uses a camera-facing drag plane containing the genomic axis. The
previous project editing handles are hidden for a reference-only selection.

Two early-drag tests exposed a separate startup race: the canvas was visible
before the 3D interaction handlers were installed. Pointer events reached the
canvas but produced neither a selection nor a camera action. The scene now shows
a loading cover until its explicit interaction-ready signal; tests wait for that
signal rather than adding a sleep. Starting a new DNA selection also dismisses
the previous inspection card.

The expanded full run also reproduced a numeric pin being saved at boundary 0
after the user entered the final boundary. The numeric input and two preview
echoes were competing state writers. The form now owns its numeric value, sends
preview changes in one direction, ignores pointer previews while the form is
active, rejects previews older than the latest numeric input, and captures the
current input value at placement. Repeated testing exposed an additional late
save acknowledgement stealing focus through an automatically opened note editor.
Numeric placement now keeps focus in its existing form (which already has a note
field); mouse placement still opens the note editor. A regression holds the first
save acknowledgement while entering the next boundary, verifies focus is retained,
then checks rapid alternating first/final-boundary placements.

Genome-grid popups previously used sequence-coordinate projection, and the
fullscreen card container introduced another screen offset. Cards now retain
the actual broad-view pick point, hover descriptions follow the pointer, and
both use shared measured bounds that avoid the dock. Regressions check multiple
chromosomes, body and label clicks, tether endpoints, pointer passthrough and an
open dock rather than only checking that a popup exists.

### Feature verification coverage

This maps intended workflows to executable checks; it is not a claim that every
possible input, device or external deployment has been tested.

| Workflow | Verification |
| --- | --- |
| Chromosome selection, immediate Ctrl-click, slow/failing saves, rapid destinations | `e2e/chromosome-navigation.spec.js`; delayed-save timing and canonical-state checks |
| Hover/click placement and dock-safe popups | `e2e/chromosome-popup.spec.js`, `tests/scene-popup.test.js` |
| Ordinary base dragging, angled view, streamed reference selection | `e2e/reference-selection.spec.js`, `e2e/scene-selection.spec.js`, `e2e/spec2-immersive.spec.js` |
| Highlights across semantic levels, wheel/right-button drag, cancellation | `e2e/broad-highlights.spec.js`, `e2e/helix-highlights.spec.js` |
| Annotation rename, hide/show, resolve/reopen, delete/restore and reload | `e2e/annotation-lifecycle.spec.js` |
| Pins, exact endpoints, sketches, comparisons, lens editing and undo | `e2e/spec2-immersive.spec.js`, `e2e/freeform-annotations.spec.js` |
| Editor following, typing/caret, reverse strand, head-on reset, empty/edge DNA | `e2e/editor-viewport.spec.js`, `e2e/editor-boundaries.spec.js`, `e2e/inline-editor.spec.js` |
| Streaming, working-copy protection, camera pan, graph zoom and dense tracks | `e2e/streaming-edit-races.spec.js`, `e2e/camera-pan.spec.js`, `e2e/replay.spec.js` |
| Gene/chromosome context and desktop/mobile layouts | `e2e/genomic-context.spec.js`, `e2e/scene-workspace.spec.js` |
| Import, history, restore, recovery and collaboration | `e2e/spec2-recovery-import.spec.js`, `e2e/workspace.spec.js`, server API tests |
| Incremental durable saves, restart, failures and authentication | `tests/workspace-persistence.test.js`, `tests/server.test.js`, `tests/startup-persistence.test.js` |
| Optimization and local research workflows | solver unit tests, `e2e/research.spec.js`, `e2e/workspace.spec.js`; research Python tests |
| AlphaFold export/adapter UI and pretrained-model UI | `e2e/alphafold.spec.js`, `e2e/pretrained-playground.spec.js`; adapter unit tests. These do not establish a live remote AF3 deployment or model quality. |

Actual configured external AF3/LLM services, full UCSC format compatibility,
scientific validation of model outputs, every GPU/browser combination and long
resource soaks remain separate checks. Existing declared scope limitations above
still apply.

### Final correction verification

- Production build passed; 171 JavaScript tests and 56 research Python tests passed.
- All 63 browser cases passed in 206.7 seconds, with zero skipped or flaky cases.
- Both numeric-pin regressions passed ten repetitions each (20/20), including
  delayed acknowledgements, retained input focus and alternating endpoints.
- The delayed-save navigation fixture displayed the target chromosome in 82 ms
  before releasing the blocked save response. This is a fixture measurement,
  not an end-to-end upstream data guarantee.
- Browser runs used fresh temporary data, isolated port 3111 and SwiftShader;
  the existing server and user data were left untouched. Local evidence is in
  `test-results/final-fixed-report.json` and `test-results/pin-final-report.json`.
- The software-rendered performance sample still had 200–250 ms scheduling
  outliers and independently loaded overlays around 4.5 seconds. This audit
  does not establish hitch-free rendering or hardware GPU frame rates.

The newly supplied files under `specs/v3/` were not implemented or modified.
Restart the running API to activate the persistence changes; refreshing the
browser alone does not update the backend.

### Pointer-targeted atlas zoom follow-up

Scrolling inward over a genome-atlas chromosome body, reference highlight or
number label now opens that chromosome immediately through the same navigation
path as Ctrl-click. The consumed wheel event does not also zoom the previously
selected chromosome. Scrolling outward or over empty space retains normal zoom;
ordinary clicks still inspect without opening. Four added browser regressions
cover those targets, delayed persistence, single-load behavior and unchanged page
scroll position. This is an existing-interface correction, not v3 implementation.

## Data documentation checked

The evidence adapter work checked the official [UCSC API documentation](https://genome.ucsc.edu/goldenPath/help/api.html) and [format documentation](https://genome.ucsc.edu/FAQ/FAQformat.html). Compatibility is declared per family; discovery alone does not establish accessibility or complete support.
