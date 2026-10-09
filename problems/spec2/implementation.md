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
- Immutable analysis input manifests with content hashes, independent execution/freshness state, stale proposal gates, original-input exports, cancellable research jobs, and explicitly synthetic Nanopore scene publication.

## Acceptance evidence

Automated evidence is being accumulated against A01–A20. Exact-coordinate tests cover reverse insertion (`AACG` to `AAGTCG`), endpoint affinity, equal and unequal replacements, deleted targets, split reference exons, and safe undo around another actor's edit. Isolated API tests cover preserved conflict proposals, explicit resolution, read-only roles and copies, stale pin rejection, and project roundtrips with pins, sketches and undo history.

Browser acceptance uses explicit synthetic custom sequences so it can test interaction independently of upstream availability. Real UCSC behavior is separately checked by bounded adapter tests. Screenshots and browser results will be recorded after the final integration run.

## Declared scope and validation limits

- The spec describes a staged release. Structural rearrangements, ancestry from suitable genotype/reference-panel inputs, and complete UCSC format compatibility remain staged capabilities. Unsupported coordinate schemas remain discoverable and labeled; they are not rendered with guessed semantics.
- GFF3/GTF import preserves exact feature intervals and source attributes. It does not yet assemble every hierarchical transcript representation.
- Genomic geometry is schematic. Simulated Nanopore windows contain explicitly unknown `N` bases and retain their synthetic identity; simulation output is not mapped onto a human assembly.
- Conservative undo conflicts require review when a grouped transaction is interleaved with overlapping newer work.
- The eight-participant usability study, controlled network loading measurements, ten-minute resource soak, and cross-device minimum-tier benchmarks require their named measurements. Unit tests and screenshots do not establish those targets.

## Data documentation checked

The evidence adapter work checked the official [UCSC API documentation](https://genome.ucsc.edu/goldenPath/help/api.html) and [format documentation](https://genome.ucsc.edu/FAQ/FAQformat.html). Compatibility is declared per family; discovery alone does not establish accessibility or complete support.
