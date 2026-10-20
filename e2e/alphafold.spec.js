import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import {testAF3ProviderConfiguration,testAF3Capabilities} from '../tests/helpers/alphafold-provider-fixture.js';
import {inputHash} from '../shared/analysis-run.js';

for(const layout of ['Studio','Immersive']){
test(`${layout}: AlphaFold database lookup and native export are usable without a GPU backend`, async ({ page }) => {
  await page.route('**/api/alphafold/config',route=>route.fulfill({json:{configured:false,submissionReady:false,capabilityStatus:'missing',providerIdentity:null,providerContractHash:null,cancellationSupported:false,legacyCancellationSupported:false}}));
  await page.goto("/");
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.route("**/api/alphafold/database/P04637", route => route.fulfill({ json: [{ entryId: "AF-P04637-F1", uniprotDescription: "Cellular tumor antigen p53", organismScientificName: "Homo sapiens", uniprotStart: 1, uniprotEnd: 393, latestVersion: 6, cifUrl: "https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif" }] }));
  await page.getByRole("button", { name: "AlphaFold", exact: true }).click();
  await expect(page.getByRole("heading", { name: "AlphaFold", exact: true })).toBeVisible();
  await page.locator('#af-accession').fill('P04637');
  await page.getByRole("button", { name: "Look up AlphaFold database", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cellular tumor antigen p53" })).toBeVisible();
  await expect(page.getByRole("link", { name: "mmCIF" })).toHaveAttribute("href", /alphafold\.ebi\.ac\.uk/);
  await page.locator('#af-type').selectOption('dna');
  await page.locator("#af-sequence").fill(">edited\nACGTACGT");
  await expect(page.locator('#af-type')).toHaveValue('dna');
  await page.locator("#af-partners").fill('[{"type":"protein","sequence":"MPEPTIDE","id":"B"}]');
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export AlphaFold3 JSON", exact: true }).click();
  const artifact = await pending;
  const input = JSON.parse(await fs.readFile(await artifact.path(), "utf8"));
  await expect(page.locator('#af-type')).toHaveValue('dna');
  expect(input.dialect).toBe("alphafold3");
  expect(input.sequences).toEqual([{ dna: { id: "A", sequence: "ACGTACGT" } }, { protein: { id: "B", sequence: "MPEPTIDE" } }]);
  await expect(page.getByRole("button", { name: "Submit AlphaFold3 job", exact: true })).toBeDisabled();
  await page.locator("#af-sequence").fill("ACNT");
  await page.getByRole("button", { name: "Export AlphaFold3 JSON", exact: true }).click();
  await expect(page.getByText(/AlphaFold3 DNA requires/)).toBeVisible();
});

test(`${layout}: AF3 submission and similarity UI require consent and display adapter results`, async ({ page }) => {
  let submitted = null;
  const jobs = [], searches = [], policies=[];
  let declaration={...testAF3ProviderConfiguration('browser-original'),cancellationSupported:false,legacyCancellationSupported:false};
  const originalDeclaration=structuredClone(declaration);
  const dnaEdits=[];page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.endsWith('/events')&&request.postDataJSON()?.type==='edit')dnaEdits.push(request.postDataJSON());});
  await page.route("**/api/alphafold/config", route => route.fulfill({ json: declaration }));
  await page.route('**/api/workspaces/*/computation-policies',async route=>{
    if(route.request().method()==='POST'){const policy={...route.request().postDataJSON(),id:'manual-fixture-policy',enabled:true};policies.push(policy);await route.fulfill({json:policy});}
    else await route.fulfill({json:{policies,runs:[]}});
  });
  await page.route("**/api/workspaces/*/alphafold/jobs", async route => {
    if (route.request().method() === "POST") {
      submitted = route.request().postDataJSON();
      const job = { id: "mock-af3", input: { name: "Test complex",dialect:'alphafold3',version:1,sequences:[{dna:{id:'A',sequence:submitted.input.sequence}}] }, providerContract:{schema:'biolens-af3-provider-contract/1',providerIdentity:originalDeclaration.providerIdentity,capabilityHash:originalDeclaration.capabilityHash,providerContractHash:originalDeclaration.providerContractHash,manifest:originalDeclaration.manifest,declaredAt:'2026-10-20T01:00:00.000Z'},status: "completed", results: { confidence: 0.8 } };
      jobs.push(job);
      await route.fulfill({ status: 202, json: job });
    } else await route.fulfill({ json: jobs });
  });
  await page.route("**/api/workspaces/*/alphafold/similarity", async route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON().consent).toBe(true);
      const job = { id: "mock-search", status: "completed", hits: [{ accession: "P04637", identityPercent: 95, alignmentLength: 40, evalue: 2e-30 }], result: "Mock BLAST report" };
      searches.push(job);
      await route.fulfill({ status: 202, json: job });
    } else await route.fulfill({ json: searches });
  });
  await page.goto("/");
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.getByRole("button", { name: "AlphaFold", exact: true }).click();
  const provider=page.getByRole('region',{name:'AF3 provider declaration',exact:true});
  await expect(provider).toContainText('Unknown — operator did not declare a model version');
  await expect(provider).toContainText('100000 total residues');
  await expect(provider).toContainText('Supported entities: protein, dna, rna');
  await expect(page.getByRole("button", { name: "Submit AlphaFold3 job", exact: true })).toBeDisabled();
  await page.locator("#af-sequence").fill("ACGTACGT");
  const expectedEnvelope={input:{name:await page.locator('#af-name').inputValue(),type:await page.locator('#af-type').inputValue(),sequence:'ACGTACGT',seed:Number(await page.locator('#af-seed').inputValue()),partners:JSON.parse(await page.locator('#af-partners').inputValue())},providerIdentity:originalDeclaration.providerIdentity,providerContractHash:originalDeclaration.providerContractHash};
  await page.getByRole("checkbox", { name: /I agree to send these sequences/ }).check();
  const policy=page.locator('.computation-policy').filter({has:page.locator('[aria-label="alphafold3 authorization"]')});
  await policy.locator('summary').click();await policy.getByRole('textbox',{name:'Policy name',exact:true}).fill('Manual exact browser input');
  await policy.getByRole('button',{name:'Authorize this bounded input',exact:true}).click();await expect.poll(()=>policies.length).toBe(1);
  await page.getByRole("button", { name: "Submit AlphaFold3 job", exact: true }).click();
  await expect(page.getByText("Test complex: completed")).toBeVisible();
  expect(submitted.input.sequence).toBe("ACGTACGT");
  expect(submitted.consent).toBe(true);
  expect({input:submitted.input,providerIdentity:submitted.providerIdentity,providerContractHash:submitted.providerContractHash}).toEqual(expectedEnvelope);
  expect(policies[0].inputHash).toBe(await inputHash(expectedEnvelope));
  expect(submitted.computation.policyId).toBe('manual-fixture-policy');
  // A later declaration is discovered on the supported panel reopen path;
  // it cannot inherit a checked consent or overwrite the pinned input draft.
  await page.getByRole('checkbox',{name:/I agree to send these sequences/}).check();
  const changed=testAF3Capabilities();changed.model={name:'Replacement fixture model',version:'declared-v2'};changed.modelVersionStatus='declared';
  changed.entities=['dna'];changed.limits={maxChains:1,maxTotalResidues:8,maxResiduesPerChain:{dna:8}};
  declaration={...testAF3ProviderConfiguration('browser-replacement',changed),cancellationSupported:false,legacyCancellationSupported:false};
  await page.getByRole('button',{name:'Close tool panel',exact:true}).click();await page.getByRole('button',{name:'AlphaFold',exact:true}).click();
  await expect(provider).toContainText('Replacement fixture model');await expect(page.locator('#af-sequence')).toHaveValue('ACGTACGT');
  await expect(page.getByRole('checkbox',{name:/I agree to send these sequences/})).not.toBeChecked();await expect(page.getByRole('button',{name:'Submit AlphaFold3 job',exact:true})).toBeDisabled();expect(jobs).toHaveLength(1);
  const originalJob=page.locator('[data-af3-job-id="mock-af3"]');await expect(originalJob.getByRole('region',{name:'Recorded AF3 provider declaration',exact:true})).toContainText('Fixture model');await expect(originalJob).not.toContainText('Replacement fixture model');
  const storedDownload=page.waitForEvent('download');await originalJob.getByRole('button',{name:'Export stored job input',exact:true}).click();const stored=JSON.parse(await fs.readFile(await (await storedDownload).path(),'utf8'));
  expect(stored.input).toEqual(jobs[0].input);expect(stored.providerContract).toEqual(jobs[0].providerContract);expect(stored.providerMetadataStatus).toBe('recorded');
  await page.locator('#af-type').selectOption('rna');await page.locator('#af-sequence').fill('ACGU');
  await expect(page.getByRole('status',{name:'AF3 input qualification',exact:true})).toContainText('entity not supported');
  await page.getByRole('checkbox',{name:/I agree to send these sequences/}).check();await expect(page.getByRole('button',{name:'Submit AlphaFold3 job',exact:true})).toBeDisabled();
  const independentExport=page.waitForEvent('download');await page.getByRole('button',{name:'Export AlphaFold3 JSON',exact:true}).click();const nativeRNA=JSON.parse(await fs.readFile(await (await independentExport).path(),'utf8'));expect(nativeRNA.sequences[0].rna.sequence).toBe('ACGU');expect(nativeRNA.providerContract).toBeUndefined();expect(jobs).toHaveLength(1);
  await page.locator("#af-protein").fill("MEEPQSDPSVEPPLSQETFSDLWKLLPEN");
  await page.locator("#af-email").fill("tester@example.com");
  await expect(page.getByRole("button", { name: "Find similar proteins", exact: true })).toBeDisabled();
  await page.getByRole("checkbox", { name: /Send this protein sequence and email/ }).check();
  await page.getByRole("button", { name: "Find similar proteins", exact: true }).click();
  await expect(page.getByRole("button", { name: "Look up P04637 in AlphaFold DB", exact: true })).toBeVisible();
  await expect(page.getByText(/95% identity/)).toBeVisible();
  expect(jobs).toHaveLength(1);expect(searches).toHaveLength(1);expect(dnaEdits).toEqual([]);
});
}
