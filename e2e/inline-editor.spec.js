import { test, expect } from "@playwright/test";

test("direct DNA typing queues edits, native highlight creates annotations, and invalid bases are rejected", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.getByRole("button", { name: "Toggle sequence dock" }).click();
  const editor = page.locator('.studio-bottom-dock').getByRole("textbox", { name: "Edit DNA bases directly" });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue(/[ACGTN]{5}/);
  const original = await editor.inputValue();
  expect(original.length).toBeGreaterThan(4);
  await editor.focus();
  await editor.evaluate(element => element.setSelectionRange(1, 3));
  await editor.pressSequentially("acgt", { delay: 15 });
  const expected = original.slice(0, 1) + "ACGT" + original.slice(3);
  await expect(editor).toHaveValue(expected.slice(0, 200));
  await expect(page.locator(".inline-editor-heading")).not.toContainText("Saving edits");
  await editor.press("Backspace");
  await expect(editor).toHaveValue((original.slice(0, 1) + "ACG" + original.slice(3)).slice(0, 200));
  await expect(page.locator(".inline-editor-heading")).not.toContainText("Saving edits");
  const valid = await editor.inputValue();
  await editor.press("x");
  await expect(editor).toHaveValue(valid);
  const correction=page.getByRole('dialog',{name:'Review bulk DNA edit'});
  await expect(correction.getByRole('textbox',{name:'Reviewed replacement DNA'})).toHaveValue('x');
  await expect(correction.getByRole('button',{name:'Apply bulk edit'})).toBeDisabled();
  await correction.getByRole('button',{name:'Cancel',exact:true}).click();
  await editor.focus();
  await editor.evaluate(element => {
    element.setSelectionRange(1, 4);
    element.dispatchEvent(new Event("select", { bubbles: true }));
    element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await page.getByRole("textbox", { name: "Name highlighted DNA annotation" }).fill("Inline highlighted region");
  await expect(page.getByRole("button", { name: "Annotate highlight" })).toBeEnabled();
  await page.getByRole("button", { name: "Annotate highlight" }).click();
  await expect(page.getByRole("textbox", { name: "Name highlighted DNA annotation" })).toHaveValue("");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
});
