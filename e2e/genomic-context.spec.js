import { test, expect } from "@playwright/test";

test("reference gene and epigenetic context remain visible without opening the 2D graph", async ({ page },testInfo) => {
  page.setDefaultTimeout(20000);
  await page.route("**/api/genome/*/chromosome-overview?*", route => route.fulfill({ json: {
    genome: "hg38", chrom: "chr11", size: 135086622,
    track: { id: "ncbiRefSeqCurated", label: "RefSeq Curated" },
    bins: [{ start: 0, end: 41628720, coverage: .2, geneCount: 1 }, { start: 41628720, end: 83257441, coverage: .7, geneCount: 1 }],
    genes: [{ start: 5225463, end: 5227071, name: "HBB", strand: "-" }],
    geneCount: 1, truncated: true, warnings: ["Partial annotation: unobserved regions are unknown."]
  } }));
  await page.goto("/");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await expect(page.locator(".genome-context")).toBeVisible();
  await page.locator(".genome-context > summary").click();
  await expect(page.locator(".context-gene-names")).toContainText("HBB");
  await expect(page.getByRole("textbox", { name: "Edit DNA bases directly" })).toBeHidden();
  await expect(page.locator(".context-track-row")).not.toHaveCount(0);
  await page.getByRole("button", { name: "Gene", exact: true }).click();
  await expect(page.getByText(/Reference gene annotations · boxes: representative exons/)).toBeVisible();
  await expect(page.getByText(/HBB.*exons/).first()).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("blender-gene-structure.png"), fullPage: true });
  await page.getByRole("button", { name: "2D tracks", exact: true }).click();
  // Isoforms share a lane; the last painted exon is the actual hit-test target.
  const exon = page.locator('.sequence-svg [data-exon="true"]').last();
  await expect(exon).toBeVisible();
  await exon.hover({ timeout: 20000 });
  await expect(page.locator(".molecule-tooltip")).toContainText("Reference exon interval");
  await exon.click({ timeout: 20000 });
  await expect(page.locator(".inspection")).toContainText("exon");
  await page.getByRole("button", { name: "Close inspector" }).click();
  await page.getByRole("button", { name: "2D tracks", exact: true }).click();
  await page.getByRole("button", { name: "Helix", exact: true }).click();
  await expect(page.getByText(/idealized DNA helix, not predicted conformation/)).toBeVisible();
  await page.getByRole("button", { name: "Gene", exact: true }).click();
  await page.getByRole("button", { name: "Chromosome", exact: true }).click();
  await expect(page.getByLabel("Gene region colors")).toBeVisible();
  await expect(page.locator(".genome-context")).toContainText("RefSeq Curated");
  await expect(page.locator(".genome-context")).toContainText("partial data");
  await expect(page.locator(".genome-context")).toContainText("not gene expression");
  await expect(page.locator(".genome-context")).toContainText("unobserved regions are unknown");
  await page.getByRole("button", { name: "2D tracks", exact: true }).click();
  await expect(page.locator(".sequence-svg")).toBeVisible();
  // At whole-chromosome scale the gene is subpixel-wide: labels are omitted,
  // but its annotation must still be drawn and inspectable rather than blank.
  const overviewGene = page.locator('.sequence-svg .track-feature[data-kind="genes"] line').last();
  await expect(overviewGene).toHaveCount(1);
  const genePointer = await overviewGene.evaluate(line => {
    const coordinate = new DOMPoint((Number(line.getAttribute("x1")) + Number(line.getAttribute("x2"))) / 2,
      Number(line.getAttribute("y1"))).matrixTransform(line.getScreenCTM());
    return { x: coordinate.x, y: coordinate.y };
  });
  // A horizontal SVG line has a zero-height DOM box even though its stroke is
  // visible. Hit its real screen coordinate with the native pointer.
  await page.mouse.move(genePointer.x, genePointer.y);
  await expect(page.locator(".molecule-tooltip")).toContainText("HBB");
  await page.getByRole("button", { name: "2D tracks", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("blender-chromosome-context.png"), fullPage: true });
});
