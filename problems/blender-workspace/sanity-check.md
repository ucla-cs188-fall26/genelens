# Feature sanity check

This review checked feature meaning and data provenance, not just passing UI tests.

| Finding | Resolution |
| --- | --- |
| Helix looked unchanged while coordinate zoom changed | Radial geometry now compresses with span; actual-turn helix detail is bounded, then an explicitly simplified coordinate backbone is used. |
| Gene button was an arbitrary zoom preset | It now frames an observed annotated gene and shows representative transcript/exon structure; absent exon metadata is labeled. |
| Chromosome was uniformly colored | Observed named gene intervals receive deterministic identity colors. Neutral and unobserved regions are distinguished from biological inactivity. |
| Tracks disappeared above the 100 kb DNA limit | Annotation-only chromosome data supplies gene intervals and observed coverage summaries without downloading full chromosome DNA. Partial provider responses are labeled. |
| Navigation removed annotations | Annotated sequence/locus snapshots are retained. Only reopening identical DNA at the same locus restores annotations automatically, preventing wrong-coordinate placement. |
| Motif/example guides could annotate unrelated working DNA | Run provenance and sequence/locus/PAM/strand checks now block mismatched results. |
| Array probes looked like methylation measurements | Probe-location tracks are explicitly identified; their locations/scores are not presented as methylation percentages. |
| Chromosome picking used world coordinates after orbit | Picking now transforms into chromosome-local coordinates. |
| 2D range dragging lacked live feedback | It now publishes snapped intermediate ranges and persists the final selection. |

## Explicit limits

- A reference chromosome atlas is not measured physical folding, a homologous-pair reconstruction, or invented cytoband/centromere data.
- Gene identity colors do not mean expression, activity, or clinical significance. Epigenetic tracks retain their source labels and tissue/assay context.
- Free-form ink is a viewport note, not a base-coordinate annotation or a molecule-attached object. It is tied to region and zoom; moving the camera does not make the stroke biological geometry.
- Fine-tuning SmolLM2 on the bundled examples demonstrates a working pipeline, not reliable functional DNA design.
- Optimization/research results depend on supplied data and model assumptions; they are not validated biological predictions. AFDB lookup, protein similarity, AF3 export, and configured AF3 backend jobs are different operations.
- Chromosome gene queries and display geometry are bounded. Truncation warnings remain visible; missing records are not evidence of absent biology.

An independent agent identified these findings before the release review. Regression evidence is recorded separately in the workspace guide.
