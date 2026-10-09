import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";

for(const layout of ['Studio','Immersive']){
test(`${layout}: AlphaFold database lookup and native export are usable without a GPU backend`, async ({ page }) => {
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
  const jobs = [], searches = [];
  const dnaEdits=[];page.on('request',request=>{if(request.method()==='POST'&&new URL(request.url()).pathname.endsWith('/events')&&request.postDataJSON()?.type==='edit')dnaEdits.push(request.postDataJSON());});
  await page.route("**/api/alphafold/config", route => route.fulfill({ json: { configured: true } }));
  await page.route("**/api/workspaces/*/alphafold/jobs", async route => {
    if (route.request().method() === "POST") {
      submitted = route.request().postDataJSON();
      const job = { id: "mock-af3", input: { name: "Test complex" }, status: "completed", results: { confidence: 0.8 } };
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
  await expect(page.getByRole("button", { name: "Submit AlphaFold3 job", exact: true })).toBeDisabled();
  await page.locator("#af-sequence").fill("ACGTACGT");
  await page.getByRole("checkbox", { name: /I agree to send these sequences/ }).check();
  await page.getByRole("button", { name: "Submit AlphaFold3 job", exact: true }).click();
  await expect(page.getByText("Test complex: completed")).toBeVisible();
  expect(submitted.input.sequence).toBe("ACGTACGT");
  expect(submitted.consent).toBe(true);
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
