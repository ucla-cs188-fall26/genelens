# Verification

Verified 2026-10-08:

- `npm test`: 60 passed, including native-input validation, mocked AF3 submission/polling, credentials isolation, workspace authorization, durable restart, and BLAST result parsing.
- `npm run build`: passed.
- `npx playwright test e2e/alphafold.spec.js`: 2 passed. Browser tests cover database metadata, downloaded native JSON, ambiguous-DNA rejection, explicit submission consent, result display, and similarity-hit navigation. External-job responses are mocked.
- Live read-only AlphaFold Database request for `P04637`: HTTP 200, nine returned predictions; reference model `AF-P04637-F1`, 393-residue protein, model v6.
- Live read-only EMBL-EBI BLAST parameter metadata: HTTP 200; supported `blastp`, protein sequence type, and `uniprotkb_swissprot` database checked.

No external sequence/job submissions or full AF3 GPU inference were performed. A configured, compatible GPU adapter is still required for live new predictions. Similarity matches are not predictions of the query's structure or function.

Existing motif detection requires running the scan and choosing **Annotate matches**; it is not automatic highlighting. Existing ancestry output is relative reference-population likelihood, not admixture/ancestry proportions.
