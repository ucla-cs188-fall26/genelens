# AlphaFold connections

BioLens separates three workflows: looking up an existing AlphaFold Database prediction, exporting a new AlphaFold3 input, and explicitly submitting that input to a configured job backend. The browser remains the interface; full AlphaFold3 inference runs elsewhere.

## Existing predictions: AlphaFold Database

The public [AlphaFold Database API](https://alphafold.ebi.ac.uk/api-docs) supplies existing **protein** structure predictions. Lookups use a UniProt accession, such as `P04637`. BioLens requests prediction metadata and provides the returned structure/confidence file links. Refreshing or polling a lookup checks the database; it does not launch inference.

An edited DNA sequence does not have an AlphaFold Database accession. A lookup does not translate DNA, match arbitrary DNA against the database, predict DNA structure, or verify an edited sequence's function. Existing reference-protein structures should not be presented as predictions for new variants or designed sequences.

## Protein similarity matching

The similarity workflow submits an explicitly supplied **protein** sequence to EMBL-EBI's NCBI BLAST service (`blastp`, `uniprotkb_swissprot`). You must supply a valid email address and explicitly consent to sending both the sequence and email to EMBL-EBI. DNA can be translated locally only after selecting its intended strand and reading frame; similarity search does not automatically establish that a DNA region encodes a protein. See the [provider's programmatic-access and fair-use guidance](https://www.ebi.ac.uk/jdispatcher/docs/webservices/).

BioLens saves the returned search job ID in its workspace, polls its status, and retrieves the plain-text BLAST report. Recognized UniProt hit accessions can then be looked up in AlphaFold Database. A similar protein is **not** a prediction for the supplied sequence, and some hits may have no database structure. The parsed identity percentage, alignment length, E-value and bit score refer to the first alignment segment (HSP), not whole-query identity. Review the report for coverage and additional segments. An unrecognized report format is flagged rather than treated as a confirmed no-hit. The displayed report is limited to 100,000 characters; truncation is explicitly flagged.

BioLens workspace APIs are `POST /api/workspaces/:id/alphafold/similarity` with `{ "sequence": "MEEPQSDPSV...", "email": "you@example.com", "consent": true }`, `GET` at the same path to list saved jobs, and `GET /api/workspaces/:id/alphafold/similarity/:jobId` to refresh one job. Workspace membership is required. Jobs have `id`, `status`, `hits`, and a plain-text `result` when completed; hit records contain `accession` and any recognized alignment statistics. Search limits are 10–10,000 amino acids, five active jobs and 200 historical jobs per workspace, with submissions throttled across the server. Do not use this for bulk unattended submissions. Tests use injected mock responses; no user's sequence is silently submitted during verification.

## Export for full AlphaFold3

Export a native AlphaFold3 JSON input for the current, edited sequence. Select the intended chain type rather than treating DNA as a protein sequence. DNA input uses `A`, `C`, `G`, and `T`; resolve ambiguous bases before export. A complex can contain multiple independently identified chains.

The simple-chain exporter uses the original supported input format (`dialect: "alphafold3"`, `version: 1`), with an explicit job name, unique chain IDs and at least one integer model seed. This is a native-code input, **not** the separate AlphaFold Server website format. Later native schema versions add capabilities this exporter does not claim to provide. See [official input documentation](https://github.com/google-deepmind/alphafold3/blob/main/docs/input.md).

For example:

```json
{
  "name": "edited-dna",
  "modelSeeds": [1],
  "sequences": [{"dna": {"id": "A", "sequence": "ACGTACGT"}}],
  "dialect": "alphafold3",
  "version": 1
}
```

The export is usable without any remote backend or API key. In a separately installed AlphaFold3 environment, pass the downloaded file to its entry point:

```sh
python run_alphafold.py --json_path=/inputs/edited-dna.json --model_dir=/models --output_dir=/outputs
```

This command belongs to the **AlphaFold3 installation**, not this Node project. Its Linux/GPU runtime, model parameters, genetic databases where needed, dependencies, resource limits and applicable terms must be arranged separately. BioLens does not install or bundle them. Follow the [official installation instructions](https://github.com/google-deepmind/alphafold3/blob/main/docs/installation.md).

## Connect a full AlphaFold3 job backend

Configure the BioLens **server**, not the browser:

```powershell
$env:BIOLENS_AF3_URL = "https://your-af3-adapter.example"
$env:BIOLENS_AF3_TOKEN = "your-backend-token"
npm run dev
```

Use your actual endpoint and credential; the example hostname is not a service. Keep credentials out of source control, exported workspaces and browser configuration. Restart BioLens after changing these environment variables. A trusted local adapter can use an HTTP loopback URL; use HTTPS for remote deployments. Do not expose an unauthenticated compute endpoint publicly.

The URL alone no longer enables **new** submissions. Set `BIOLENS_AF3_CAPABILITIES` to a JSON declaration matching the installed adapter. Missing, malformed or unverified declarations disable new submissions, not offline export or tracking original jobs. For example, start with this deliberately **unverified** declaration and replace its identity, review date, supported entities and limits with facts verified against your actual installation:

```powershell
$env:BIOLENS_AF3_CAPABILITIES = @'
{
  "schema": "biolens-af3-provider-capabilities/1",
  "provider": {"id": "replace-with-your-provider", "name": "Your adapter"},
  "model": {"name": "AlphaFold3", "version": null},
  "modelVersionStatus": "unknown",
  "adapterVersion": "biolens-af3-http-jobs/1",
  "input": {"dialect": "alphafold3", "versions": [1]},
  "entities": ["protein"],
  "limits": {"maxChains": 1, "maxTotalResidues": 1000, "maxResiduesPerChain": {"protein": 1000}},
  "cancellation": {"supported": false},
  "declaration": {
    "source": "Replace with your installation documentation and access review",
    "reviewedAt": "2026-10-20T00:00:00.000Z",
    "accessAndLicense": "unverified"
  }
}
'@
```

These example limits are not claims about AlphaFold3 capacity or your GPU. Declare only supported chain types (`protein`, `dna`, `rna`), with one per-chain limit for each declared type. The declaration is bounded to 16 KiB, 26 chains and 100,000 total residues; an operator may specify lower limits. Use a known model version with `modelVersionStatus: "declared"`, or retain `version: null` and `"unknown"`; BioLens does not independently verify the installed model. Set `accessAndLicense` to `"operator-confirmed"` only after confirming authorization and applicable terms yourself. This is an operator attestation, not a license grant. Restart the server after configuring the declaration, then review it in the panel before consenting.

BioLens validates the draft against that declaration and pins its provider identity and contract hash to consent and automatic-policy authorization. A changed declaration requires fresh review; it does not silently reauthorize or resubmit. Direct BioLens API callers must include the current `providerIdentity` and `providerContractHash` alongside `input` and consent in a new job request. Those fields belong to the BioLens request, **not** the native AlphaFold3 file or the adapter's HTTP input below. Saved jobs retain their original declaration; historical jobs without one remain explicitly unrecorded rather than inheriting today's settings. Metadata export can include that provenance, while native JSON export remains portable and does not require backend readiness.

Declare cancellation support only if the adapter implements `POST /jobs/:id/cancel` with a normal job-status response. `BIOLENS_AF3_CANCEL_SUPPORTED=true` is the separate compatibility setting for legacy jobs without a captured declaration; it does not enable new-submission readiness or override a new job's captured cancellation support.

`BIOLENS_AF3_URL` names a **custom adapter**, not the AlphaFold Database API, AlphaFold Server website, or an arbitrary provider's incompatible API. BioLens forwards the configured token as `Authorization: Bearer <token>`. Submission requires an explicit user action acknowledging that the submitted sequence leaves the browser and may leave the machine, incur costs, or be retained by the provider. Looking up database predictions does not imply permission to submit workspace sequences.

The adapter contract is deliberately small:

| Request | Response |
| --- | --- |
| `POST /jobs` with JSON `{ "input": <native AlphaFold3 JSON> }` | JSON containing a stable string `id` and a job `status` |
| `GET /jobs/:id` | JSON containing that job's `status` and, when available, results |

Job status values are `queued`, `running`, `completed`, `failed`, or `cancelled`. The optional `results` field may include a provider message and artifact links; prediction/confidence output should remain distinguishable from a mere successful submission. An accepted job is not evidence that inference has finished. Adapter operators should expose downloadable mmCIF structure files and the corresponding confidence JSON, with access controls appropriate to the submitted data. BioLens displays returned metadata/links; it does not automatically download these remote files.

### Implementing the adapter

On the GPU host, implement these endpoints around a durable job queue. Validate input size, chain alphabets and resource limits; assign server-generated opaque job IDs; store each input in an isolated job directory; and enqueue the AlphaFold3 invocation. Launch the process with an argument list, **not** a shell command assembled from user input. Never accept client-provided filesystem paths or execute client-provided code. Constrain concurrent jobs to the host's GPU capacity.

The worker runs the separately installed AlphaFold3 entry point against that job's JSON. Mark it running, collect bounded logs, enforce timeout/resource limits, and mark it succeeded only after the process exits successfully and required output artifacts are present. Preserve meaningful failure messages without exposing credentials or host filesystem details. Protect both status and artifact retrieval with authentication and job ownership checks; retain/purge input and output according to a documented policy. Persist queue state so a restart does not silently lose submitted jobs.

If using a managed provider, this adapter translates the contract into that provider's documented submission/status APIs and handles its authentication and artifact storage. This integration does **not** claim that the public AlphaFold Server website has a supported job-submission API. Native-code input and that website's input format are distinct.

## Interpretation and verification limits

AF3 outputs are structural predictions, not biological-function validation. Database lookups refer to previously deposited proteins, while submitted/exported inputs describe the actual supplied chains. Neither proves that a DNA edit, guide, or generated sequence performs its intended function.

Local/mock tests can verify input generation, connection configuration, submission and polling behavior. A live database lookup verifies database connectivity. Full GPU inference remains unverified until a real configured backend completes a job and its structure/confidence artifacts are checked; no such runtime is bundled with BioLens.
