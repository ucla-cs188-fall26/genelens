AC28 matched Studio visual comparison — 2026-10-09

Scope and source selection
The v4 specification section 3.1 explicitly preserves the existing Blender-style
shell, typography/colors and recognizable panel/tool roles. AC28 requires a
visual regression review and a record of intentional changes. The specification
intro/R5 instead links baseline 181bd6bce423 and its older teal-shell artifacts.
That baseline does not represent the later committed Blender interface. This
comparison therefore explicitly uses c380bb7 as the Blender-style reference,
not as a silent replacement for R5. AC28 requires comparison and documented
intentional changes, not a separate product/user approval ceremony. The user's
Blender-interface request and section 3.1 support this style reference while the
older R5 discrepancy remains explicit; no pixel-identity claim is made.

Reproduction
Test source: ../matched-studio-capture.spec.js, copied unchanged into each
isolated snapshot's e2e directory. Baseline source c380bb7 was built within its
own temporary git archive, not in the main worktree. Build succeeded in 16.74 s:
index-ub_VYmBC.js / GenomeScene-Dfe0UrlZ.js / index-Boiyw5R6.css.
It reused the installed dependency tree through junctions (including .venv),
rather than reinstalling historical dependencies; this is a matched environment
comparison, not proof of a historical lockfile reproduction.

Current source 3c5456f, runtime 3d43b23, uses its frozen matching production build:
index-BVFbaOIv.js / GenomeScene-_DQAk4k8.js / index-BFKF_8aH.css.
Both used Chromium 156.0.8078.4, DPR 1, the same browser configuration and a fresh
page per viewport. API responses are synthetic: 120 bases (ACGT repeated 30),
custom genome/sequence identity, no tracks or selected feature, sequence level,
center 60, span 72, rotation 0, camera null/head-on, dock open at 28 percent.
Properties/navigation remain closed. Current explicitly selects Studio;
the older source has no layout switch. Fonts, two animation frames and the same
one-second settling allowance precede capture. This is not performance evidence.

Artifacts and results
baseline-c380bb7-1440x1000.png / studio-3c5456f-1440x1000.png
baseline-c380bb7-390x844.png / studio-3c5456f-390x844.png
Matching JSON files retain source labels, fixture, loaded assets, bounding boxes,
ARIA snapshots, control labels and requests. Both runs passed 2/2 captures with
zero page errors (baseline 6.6 s; current 6.1 s). Reports are retained at:
../../../test-results/v4-visual-baseline-c380bb7-report.json
../../../test-results/v4-visual-studio-3c5456f-report.json
Existing committed screenshot baselines were not overwritten.

Observed comparison and intentional differences
Desktop retains the charcoal Blender-style shell, amber active controls, teal
DNA, menu strip, workspace tabs, left tool rail and bottom sequence dock.
Canvas geometry is identical: x0/y82/1440x870. The editor geometry is identical:
x73/y772.40625/1336x44. DNA framing and core panel placement remain recognizable.
Current adds explicit Studio/Immersive choice, command palette, layout arrangement
and automatic-context entry points. Search shifts horizontally to accommodate
the added controls. These are v4 functionality/accessibility additions.

Mobile retains the same core arrangement and full compact molecular framing.
Current adds a dedicated visible layout-choice row and reduces brand text.
The compact Context control sits beside the viewport heading rather than across
the molecule. Canvas changes from x0/y118/390x678 to x0/y159/390x637; the 41 px
header increase is a real tradeoff, not pixel parity. Editor width remains348px;
its y-coordinate changes from635.171875 to646.640625. Dock remains28 percent.

The captured control-label inventory loses no baseline labels at either size.
New labels include Studio/Immersive layout, Command palette Ctrl K, Arrange this
layout and Automatic local context. Inventory uses DOM dimensions and can include
closed-menu descendants; this alone does not prove visibility or operability.
The ARIA snapshots and screenshots accompany it, and functional browser tests
remain the separate interaction evidence. This capture does not exercise every
menu, open Properties panel, scientific track or annotation state.

Direct four-image review
All four PNGs listed above were opened and visually reviewed directly, not only
compared through the DOM inventory. No new material desktop obstruction or loss
of the main molecular/editor arrangement is visible in this matched fixture.
At 390x844 the added layout row consumes visible vertical space, as quantified
above. The smaller brand and relocated compact Context control are visible
intentional adjustments, not evidence of a missing navigation function.
Both mobile images show a vertically constrained sequence dock: its text area
is visible, but the desktop annotation/undo controls are not visible in this
static crop. Both show a horizontally clipped workspace tab strip. These are
shared compact-layout constraints, not newly introduced removals established by
this comparison; scrolling and alternate tool access require interaction tests.
Small molecular base labels are not individually legible at this mobile scale
in either capture; the visible sequence editor supplies readable base text.
This review does not claim that either constraint is universally acceptable or
that hidden controls are operable based on screenshots alone.

Conclusion
The matched captures support recognizable Studio continuity with documented
v4 additions and a mobile header-height tradeoff. They do not establish exact
pixel identity or complete visual-state coverage. AC28 adds no separate user
approval gate. The specified usability pilot remains an independent requirement,
not something these matched screenshots can establish.
