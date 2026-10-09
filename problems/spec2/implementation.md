# Spec 2 implementation

Source: `specs/spec2.txt`. Branch: `feature/spec2-implementation`, based on the immersive workspace branch. This document records implementation and evidence separately; it is not a declaration that every proposed release gate has passed.

## Implemented foundations

- Canonical zero-based, half-open interval and boundary identities; IUPAC DNA and reverse-complement input; persistent sequence segments with separate reference mapping.
- Annotation affinity, retained deleted targets, split mappings, explicit reanchoring, lifecycle operations, vector locus sketches, and separate view sketches.
- Authored inverse operations, grouped typing undo/redo, explicit overlapping-edit proposals and resolution history, viewer/editor roles, editable copies, separate document/presentation indexes, and periodic snapshots.
- Native local sequence lens, conventional editor using the same range and strand, bulk-edit preview, draft recovery on failed saves, exact coordinate alternatives, and keyboard feature inspection.
- Scene gesture ownership, base-density precision threshold, snapped boundary preview, pin drag/click, locus-plane sketch capture, anchored record cards, reverse display, and graphics-loss conventional access.
- Discoverable track compatibility catalog, supported gene/interval/signal families, signed signal baseline, missing-value gaps, stable record IDs, provenance, central request pacing, deduplication, backoff, and explicit partial data.
- FASTA, BED, GFF3/GTF interval and project import previews; FASTA/BED export; project history validation and regenerated inverse metadata on import.
- BED annotation export maps stable surviving fragments to reference coordinates, preserving replacement gaps. Inserted or custom annotations use an explicitly named project contig with local coordinates. VCF export represents a verified linear reference window as one complex allele; it does not infer genotypes or decompose linked changes into independent calls.
- Immutable analysis input manifests with content hashes, independent execution/freshness state, stale proposal gates, original-input exports, cancellable research jobs, and explicitly synthetic Nanopore scene publication.

## Acceptance evidence

Automated evidence is being accumulated against A01–A20. Exact-coordinate tests cover reverse insertion (`AACG` to `AAGTCG`), endpoint affinity, equal and unequal replacements, deleted targets, split reference exons, and safe undo around another actor's edit. Isolated API tests cover preserved conflict proposals, explicit resolution, read-only roles and copies, stale pin rejection, and project roundtrips with pins, sketches and undo history.

Browser acceptance uses explicit synthetic custom sequences so it can test interaction independently of upstream availability. Real UCSC behavior is separately checked by bounded adapter tests. Screenshots and browser results will be recorded after the final integration run.

### A01–A20 evidence map

This table identifies existing checks, not a blanket pass result. A passing individual test establishes only its named scenario; final run results and remaining manual checks must be recorded separately.

| Gate | Existing automated evidence | Coverage boundary / remaining verification |
| --- | --- | --- |
| A01 Fresh workspace | `tests/demonstration.test.js`, `tests/demonstration-routes.test.js`, `e2e/scene-workspace.spec.js` | Offline bundled reference integrity and shell composition; final source-date presentation and control occlusion measurement remain separate checks. |
| A02 Ambiguous search | `e2e/workspace.spec.js`, UCSC search adapter | Existing search navigation; exhaustive ambiguous gene/transcript keyboard choice scenario is not established by adapter tests. |
| A03 Zoom/rotate identity | `tests/coordinate-model.test.js`, `e2e/spec2-immersive.spec.js`, `e2e/replay.spec.js` | Canonical identities, retained sketches and pointer-centered genomic zoom; every semantic transition requires explicit visual verification. |
| A04 Supported evidence inspection | `tests/evidence-import.test.js`, `tests/track-projection.test.js`, `e2e/spec2-immersive.spec.js`, `e2e/genomic-context.spec.js` | Exact raw fields, signed signal and scene cards; specialized unsupported families are outside claimed support. Dense overflow access in every scene mode remains an audit item. |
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
- The eight-participant usability study, controlled network loading measurements, ten-minute resource soak, and cross-device minimum-tier benchmarks require their named measurements. Unit tests and screenshots do not establish those targets.

## Data documentation checked

The evidence adapter work checked the official [UCSC API documentation](https://genome.ucsc.edu/goldenPath/help/api.html) and [format documentation](https://genome.ucsc.edu/FAQ/FAQformat.html). Compatibility is declared per family; discovery alone does not establish accessibility or complete support.
