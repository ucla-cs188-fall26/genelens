import { test, expect } from "@playwright/test";

function annotationResponse(page, type) {
  return page.waitForResponse(response => response.url().endsWith("/events") &&
    response.request().method() === "POST" && response.request().postDataJSON()?.type === type);
}

test("freeform viewport ink and notes persist separately from base-coordinate annotations", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.getByRole("button", { name: "Bases", exact: true }).click();
  await expect(page.locator(".zoom-level")).toContainText("72 bp");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.locator(".studio-menu > summary").filter({ hasText: /^Annotate$/ }).click();
  await page.getByRole("button", { name: "View sketch (camera attached)", exact: true }).click();
  const surface = page.getByTestId("freeform-annotation-canvas");
  const bounds = await surface.boundingBox();
  const x = bounds.x + bounds.width * .42, y = bounds.y + bounds.height * .42;
  const strokeSaved = annotationResponse(page, "freeformAnnotation");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 110, y - 30, { steps: 12 });
  await page.mouse.up();
  const stroke = await strokeSaved;
  expect(stroke.ok(), await stroke.text()).toBeTruthy();
  const payload = stroke.request().postDataJSON().payload;
  expect(payload.points.length).toBeGreaterThan(2);
  expect(payload.points.every(point => point.every(value => value >= 0 && value <= 1))).toBeTruthy();
  await expect(surface.locator("polyline")).toHaveCount(1);
  await surface.dblclick({ position: { x: bounds.width * .55, y: bounds.height * .52 } });
  await page.getByRole("textbox", { name: "Freeform annotation text" }).fill("Viewport observation, not a base range");
  const noteSaved = annotationResponse(page, "freeformAnnotation");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  expect((await noteSaved).ok()).toBeTruthy();
  await expect(page.locator(".freeform-note")).toContainText("Viewport observation, not a base range");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.reload();
  await expect(page.locator(".freeform-note")).toContainText("Viewport observation, not a base range");
  await expect(surface.locator("polyline")).toHaveCount(2);
  await page.locator(".studio-menu > summary").filter({ hasText: /^Annotate$/ }).click();
  await page.getByRole("button", { name: "View sketch (camera attached)", exact: true }).click();
  const noteRemoved = annotationResponse(page, "removeFreeformAnnotation");
  await page.getByRole("button", { name: "Remove freeform note Viewport observation, not a base range", exact: true }).click();
  expect((await noteRemoved).ok()).toBeTruthy();
  await expect(page.locator(".freeform-note")).toHaveCount(0);
  await expect(surface.locator("polyline")).toHaveCount(1);
  expect(errors).toEqual([]);
});
