# BioLens immersive workspace

The interface is rebuilt around a persistent, nearly full-window 3D viewport rather than a dashboard of cards. Compact application and workspace bars frame the canvas; detailed controls appear only when requested.

## Working in the viewport

- Orbit the scene with the left mouse button and pan with the right mouse button. Wheel zoom changes genomic scale without scrolling the page.
- Choose Bases, Helix, Gene, Chromosome, or Genome for explicit scale changes.
- Open File/Scene controls for workspace creation, reference assemblies, overlays, and imports/exports.
- Open Properties to inspect scene information; selecting a feature also opens its inspection panel.
- Open the sequence dock for direct DNA typing, annotations, and reference tracks. Scientific tool tabs open floating panels without replacing or remounting the scene.
- Right-click the viewport for contextual actions. Escape dismisses transient menus.
- Free-form annotation draws screen-space ink; double-click to write a note. Ink is anchored to the displayed genomic view and is distinct from DNA-range annotations, which still use Select DNA and the sequence dock.
- Genomic context stays visible beside the canvas, including named genes and loaded methylation/acetylation records. Gene view shows representative transcript/exon intervals when source annotations provide them; missing assay data is not a negative biological finding.
- Chromosome view uses distinct colors to identify annotated genes. Coverage summaries and upstream truncation warnings are explicitly separated from gene expression or activity.

## Why the genome overview is schematic

BioLens has chromosome names, reference lengths, and loaded sequence/track coordinates. Those data do not specify the physical three-dimensional arrangement of an organism's chromosomes inside a nucleus. The genome overview is therefore a labeled reference chromosome atlas, not a predicted genome fold. Each rod represents one reference chromosome rather than an invented homologous pair; heights are scaled to reference base-pair lengths, with megabase labels. The display does not invent centromeres or cytobands. Rod thickness and spacing are presentation choices; chromosome-length metadata and selected genomic coordinates are the meaningful values.

AlphaFold protein structures do not establish chromosome folding. A scientifically supported nuclear conformation view would need separate experimental contact maps and an explicit reconstruction method, with uncertainty presented alongside the geometry. BioLens must not imply that an attractive chromosome schematic supplies those missing measurements.

## Pretrained inference

Open Training (Inverse design lab), choose Pretrained mode, enter a prompt, and run the pretrained model. Base completion uses SmolLM2-135M; chat uses SmolLM2-135M-Instruct. This runs the original model weights without fine-tuning. First use downloads public Hugging Face weights; later requests reuse the cache. Python model dependencies must be installed as described in the main repository setup. Inference runs in the server's Python process, using available CUDA or CPU; it does not run inside the browser or validate DNA designs.

Browser tests mock both inference modes and check prompt payloads and response display without downloading model weights. A separate cached base-model inference smoke check exercises the real backend. Chat-model cold download and output quality are not established by those checks.

## Verification

Browser regressions cover viewport occupancy, wheel capture, menus and context actions, optional sequence/inspection panels, explicit genome and chromosome levels, responsive sizing, and preservation of the canvas while opening scientific tools. Freeform ink/note tests exercise real pointer gestures, persistence through reload, and deletion. Gene-context tests check named genes, exon labels, chromosome data warnings, and wide-view 2D reference tracks. Existing editing, base-snapped annotation, collaboration, replay, optimization, research, and AlphaFold tests remain part of the regression suite.

An independent audit also checks that synthetic guide examples cannot be presented as verified genomic binding and that motif matches cannot annotate unrelated sequences. The CRISPR browser regression generates candidates from the actual open DNA and attempts to check rendered Cas9 sequence/PAM evidence through real raycasting, rather than accepting a visible canvas as proof of a molecular overlay. The verified-candidate generation and display guard checks passed, and screenshots show a Cas9 schematic; the stricter Cas9 raycast assertion remains unresolved because the tested pointer locations hit overlapping gene/base geometry. Do not interpret that case as a passing molecular-overlay regression.

Reference gene isoforms share a collapsed track lane; this is not a full UCSC-style transcript-packing layout. Gene/exon labels are intentionally omitted at subpixel widths, while their reference intervals remain drawn and inspectable.

Latest verification: 76 JavaScript unit tests and the production build passed. Across native Chromium runs, 18 of the 20 browser cases passed after UI-selector adaptations. Two full-case results remain unverified: the strict Cas9 raycast case above, and the long collaboration/edit/replay workflow, which reached successful restore/playback but encountered a persistent notification over the Return to live control. The test now dismisses that notification, but this final adaptation has not been rerun. Do not claim a completely passing browser suite.

The latest native Intel Iris Xe sample measured zoom animation callback intervals averaging 17.04 ms (95th percentile 16.7 ms, maximum 66.6 ms), with one interval above 50 ms. Sequence-first loading took 275 ms and subsequent cached overlays 47 ms; two region requests were issued and no additional requests appeared in the quiet period. An earlier sample had a 150.1 ms maximum interval, so occasional hitches remain. These are main-thread callback timings, not measured GPU-presented frame rates or cold-network guarantees.

The interface does not make cold reference-network requests instantaneous or certify the scientific tools for clinical use. Rendering and loading measurements should be interpreted separately.
