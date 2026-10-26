import { test, expect } from "@playwright/test";
import { examples } from '../shared/examples.js';
test("live UCSC browsing, molecular detail, edits, annotations, replay, collaboration and optimization", async ({
  page,
  browser,
},testInfo) => {
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Toggle sequence dock" }).click();
  const tracksToggle=page.getByRole('button',{name:'2D tracks',exact:true});
  if(await tracksToggle.getAttribute('aria-pressed')!=='true')await tracksToggle.click();
  await expect(tracksToggle).toHaveAttribute('aria-pressed','true');
  await expect(
    page.getByText("Watson–Crick pairing", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".region-summary")).toContainText("UCSC");
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(page.locator(".sequence-svg")).toContainText("HBB");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.waitForFunction(
    () =>
      document
        .querySelector(".scene canvas")
        ?.getContext("webgl2")
        ?.getParameter(0x0ba2)?.[2] > 0,
  );
  await page.screenshot({
    path: testInfo.outputPath("genome-desktop.png"),
    fullPage: true,
  });
  const inspectedGene = page.locator('.track-feature[data-kind="genes"] [data-exon="true"]').last();
  await inspectedGene.hover({ timeout: 20000 });
  await expect(page.locator(".molecule-tooltip")).toContainText("HBB");
  await inspectedGene.click({ timeout: 20000 });
  await expect(page.locator(".inspection")).toContainText(
    "Source feature details",
  );
  await page.screenshot({
    path: testInfo.outputPath("gene-inspector.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Close inspector" }).click();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page
    .getByRole("button", { name: "Genes & transcripts", exact: true })
    .click();
  await expect(page.locator(".sequence-svg")).not.toContainText(
    "RefSeq Curated",
  );
  await page
    .getByRole("button", { name: "Genes & transcripts", exact: true })
    .click();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("button", { name: "Chromosome", exact: true }).click();
  await expect(page.locator(".scene-heading")).toContainText(
    "WHOLE CHROMOSOME",
  );
  await page.waitForTimeout(800);
  await page.screenshot({ path: testInfo.outputPath("chromosomes.png"), fullPage: true });
  await page.getByRole("button", { name: "Bases", exact: true }).click();
  await expect(page.locator(".zoom-level")).toContainText("72 bp");
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.getByRole("button", { name: "Create DNA from scratch" }).click();
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Workspace name", exact: true })
    .fill("Browser collaboration test");
  await page.getByLabel("New DNA sequence").fill("ACGT".repeat(30));
  await page
    .getByRole("button", { name: "Create 1 workspace", exact: true })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Browser collaboration test",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".region-summary")).toContainText("120 bp open");
  await page.getByRole("button", { name: "Sequence editor", exact: true }).click();
  await page.getByRole("button", { name: "Advanced range editor", exact: true }).click();
  await page.getByLabel("Edit start").fill("3");
  await page.getByLabel("Edit end").fill("6");
  await page.getByLabel("Replacement DNA").fill("AAA");
  await page.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(page.locator('.toast.notice[role="status"]').filter({has:page.getByRole('button',{name:'Dismiss notice',exact:true})})).toContainText("Sequence edit saved");
  await page.getByLabel("Annotation label").fill("Candidate regulatory site");
  await page
    .getByRole("button", { name: "Add annotation", exact: true })
    .click();
  await expect(page.locator(".annotation-list")).toContainText(
    "Candidate regulatory site",
  );
  await page
    .getByRole("button", { name: "Share workspace", exact: true })
    .click();
  const invitation = await page.getByLabel("Invitation link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  const context2 = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    }),
    p2 = await context2.newPage();
  await p2.goto(invitation);
  await expect(
    p2.getByRole("heading", { name: "Browser collaboration test" }),
  ).toBeVisible();
  await expect(page.locator(".collaborator")).toHaveCount(2);
  await p2.getByRole("button", { name: "Sequence editor", exact: true }).click();
  await p2.getByRole("button", { name: "Advanced range editor", exact: true }).click();
  await p2.getByLabel("Edit start").fill("10");
  await p2.getByLabel("Edit end").fill("12");
  await p2.getByLabel("Replacement DNA").fill("TT");
  await p2.getByRole("button", { name: "Replace", exact: true }).click();
  await expect(p2.locator('.toast.notice[role="status"]')).toContainText("Sequence edit saved");
  await expect(page.locator(".region-summary")).toContainText("revision");
  await page.screenshot({
    path: testInfo.outputPath("collaboration.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: /^Version history/ }).click();
  await expect(page.locator(".history-events")).toContainText(
    "added an annotation",
  );
  await expect(page.locator(".history-events")).toContainText("edited DNA");
  await page.getByLabel("History revision").fill("1");
  await expect(page.locator(".replay-controls")).toContainText("Revision 1");
  if (await page.getByRole("button", { name: "Dismiss notice" }).isVisible())
    await page.getByRole("button", { name: "Dismiss notice" }).click();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await expect(page.getByRole("dialog", { name: "Preview version restoration" })).toContainText("Existing history and named versions will remain available");
  await page.getByRole("button", { name: "Confirm restoration", exact: true }).click();
  await expect(page.locator('.toast.notice[role="status"]').filter({ hasText: 'Version restored' })).toBeVisible();
  await page.getByLabel("Replay speed").selectOption("1");
  await page.getByRole("button", { name: "Play replay" }).click();
  await expect(page.getByRole("region", { name: "Historical playback" })).toContainText("Revision");
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("history.png"), fullPage: true });
  if (await page.getByRole("button", { name: "Dismiss notice" }).isVisible())
    await page.getByRole("button", { name: "Dismiss notice" }).click();
  await page.getByRole("button", { name: "Return to live" }).click();
  await page
    .getByRole("button", { name: "Optimization studio", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Minimal guide set", exact: true })
    .click();
  // This PAM-free custom sequence has no biological guide candidates. Deliberately
  // pin the synthetic optimization fixture rather than expecting invented guides.
  await page.locator('#solver-input').fill(JSON.stringify(examples['minimal-guides']));
  await page
    .getByRole("button", { name: "Run optimization", exact: true })
    .click();
  await expect(page.locator(".solver-status")).toContainText("Optimal");
  await expect(page.locator(".table-row:not(.header)")).toHaveCount(6);
  await page.screenshot({ path: testInfo.outputPath("optimization.png"), fullPage: true });
  await page
    .getByRole("button", { name: "Motif detection", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Use open sequence", exact: true })
    .click();
  const motifResponse = page.waitForResponse(response => response.url().endsWith("/api/optimize/motif") && response.request().method() === "POST");
  await page
    .getByRole("button", { name: "Run optimization", exact: true })
    .click();
  const motif = await motifResponse;
  expect(motif.ok(), await motif.text()).toBeTruthy();
  await expect(page.locator(".solver-status")).toContainText("Complete");
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByLabel("Your name").fill("Browser scientist");
  await page
    .getByLabel("Email", { exact: true })
    .fill("browser-" + Date.now() + "@example.test");
  await page
    .getByLabel("Password", { exact: true })
    .fill("browser-test-password");
  await page
    .getByRole("button", { name: "Create account & save", exact: true })
    .click();
  await expect(page.locator(".toast[role=status]")).toContainText("Account saved");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Browser collaboration test" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Genome browser", exact: true }).click();
  await expect(page.locator(".collaborator").filter({ hasText: "Browser scientist" })).toContainText(
    "Browser scientist",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: testInfo.outputPath("genome-mobile.png"),
    fullPage: true,
  });
  await expect(page.locator(".app")).toBeVisible();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  expect(errors).toEqual([]);
  await context2.close();
});
test("gene and chromosome search navigate to appropriate scales", async ({
  page,
}) => {
  page.setDefaultTimeout(20000);
  await page.goto("/");
  await expect(page.locator(".region-summary")).toContainText("UCSC");
  await page.getByLabel("Search genome").fill("TP53");
  await page
    .locator(".search-form")
    .getByRole("button", { name: "Search", exact: true })
    .click();
  await expect(page.locator(".search-results")).toBeVisible();
  await page.locator(".search-results button").first().click();
  await expect(page.locator(".zoom-level")).toContainText("kb");
  await page.getByLabel("Search genome").fill("chr17");
  await page
    .locator(".search-form")
    .getByRole("button", { name: "Search", exact: true })
    .click();
  await expect(page.locator('.search-results')).toContainText('locally validated preview');
  await expect(page.locator('.zoom-level')).toContainText('kb');
  await expect(page.locator(".search-results button").first()).toContainText("Genomic coordinates");
  const chromosomeLoad=page.waitForResponse(response=>response.url().endsWith('/events')&&response.request().method()==='POST'&&response.request().postDataJSON()?.type==='browse'&&response.request().postDataJSON()?.payload?.chrom==='chr17');
  await page.locator(".search-results button").first().click();
  const loaded=await chromosomeLoad;
  const loadResult=await loaded.json();
  expect(loaded.ok(),JSON.stringify({request:loaded.request().postDataJSON(),error:loadResult.error})).toBeTruthy();
  await expect(page.locator(".scene-heading")).toContainText(
    "WHOLE CHROMOSOME",
  );
});
