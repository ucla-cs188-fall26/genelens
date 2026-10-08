# 3D-first workspace

The main canvas remains mounted when opening tools. Tool panels are independently scrollable drawers; sequence tracks sit below the scene, and the inline DNA editor does not require a modal.

Controls:

- Wheel over the scene: coordinate zoom without page scrolling; physical wheel deltas are normalized and view renders are coalesced per animation frame.
- Drag: orbit; right-drag: camera pan. Gesture endpoints are saved/restored in the view history; intermediate orbital paths are not recorded.
- **Chromosome**: selected chromosome's full-length, clickable coordinate schematic.
- **Genome**: chromosome collection. Click a chromosome to open its coordinate view without a blocking DNA fetch.
- **Bases / Helix / Gene**: sequence detail. Returning from an overview uses the editable DNA locus when available.
- **Select DNA**: drag across bases on the 3D molecule to highlight editable DNA; orbit is disabled during selection.
- Type in the inline sequence field to insert/replace/delete bases. Native text selection also highlights DNA; supply a label and choose **Annotate highlight**.

Typing is optimistic and saves in order. Switching workspaces cancels unsent edits. If a collaborator changes the DNA while edits are queued, remaining edits stop with a review-and-retry message rather than applying at stale coordinates.

The chromosome representation is a coordinate schematic, not measured physical folding. At larger sequence spans the helix is also a level-of-detail schematic, not an atomically resolved model. Reference sequences/tracks are loaded asynchronously and may take time on a cold network.

## Loading improvements

Initial region loading requests sequence first. Optional track enrichment is guarded against workspace switches and intervening sequence changes. Browsing uses stable, bounded tiles with a six-entry client cache; metadata arrives in a lower-priority React transition. UCSC starts remain spaced by at least 1.05 seconds, but an earlier slow response no longer blocks later request starts. Track projection is memoized and 3D features share instanced geometry per track, retaining original feature metadata.

## Measured native-GPU check

At 2026-10-08 20:42:21 UTC Chromium used Intel Iris Xe through ANGLE/D3D11. The latest scripted 24-wheel-event sample, after track instancing, measured:

| Metric | Result |
| --- | --- |
| Mean animation callback interval during zoom | 21.55 ms |
| 95th percentile interval | 50 ms |
| Maximum interval | 100 ms |
| Intervals over 50 ms | 2 |
| Sequence request | 53 ms |
| Optional overlay enrichment | 119 ms |
| Requests after settling | 0 |

These are main-thread animation callback measurements, not GPU-presented FPS or a guarantee across hardware/networks. Some hitches remain. Sequence is usable before overlays arrive. Separate warmed sequence responses measured 447, 69 and 13 ms; these do not establish cold-start performance. An earlier pre-instancing loaded-track sample had nine intervals over 50 ms and a 66.6 ms 95th percentile; this comparison is observational, not a controlled benchmark.

Tests cover wheel cancellation, persistent canvas across tools, distinct chromosome/genome controls, native inline typing and annotations, request spacing/caching, and permission/replay regressions. Full physical chromosome reconstruction is not implemented.
