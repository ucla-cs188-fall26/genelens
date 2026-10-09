import { test, expect } from "@playwright/test";

for(const layout of ['Studio','Immersive']){
test(`${layout}: pretrained base and chat inference run without starting fine-tuning`, async ({ page }) => {
  page.setDefaultTimeout(20000);
  const requests = [];
  await page.route("**/api/workspaces/*/pretrained-generate", async route => {
    const input = route.request().postDataJSON();
    requests.push(input);
    await route.fulfill({ json: { text: `${input.mode} mock response`,
      model: input.mode === "chat" ? "HuggingFaceTB/SmolLM2-135M-Instruct" : "HuggingFaceTB/SmolLM2-135M",
      device: "cpu", promptTokens: 8, generatedTokens: 12,
      limitations: "Small language-model output is not biological validation." } });
  });
  const trainingWrites = [];
  page.on("request", request => {
    if (request.method() === "POST" && /\/(?:train|training)(?:\?|$)/.test(request.url())) trainingWrites.push(request.url());
  });
  await page.goto("/");
  await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:layout,exact:true}).click();
  await expect(page.locator('[data-layout]')).toHaveAttribute('data-layout',layout.toLowerCase());
  await page.getByRole("button", { name: "Inverse design lab", exact: true }).click();
  const playground = page.getByRole("region", { name: "Pretrained model playground" });
  await expect(playground).toBeVisible();
  await playground.getByLabel("Pretrained mode", { exact: true }).selectOption("chat");
  await playground.getByRole("textbox", { name: "Pretrained model prompt" }).fill("Explain genes briefly.");
  await playground.getByRole("button", { name: "Run pretrained model", exact: true }).click();
  await expect(page.getByLabel("Pretrained model response")).toContainText("chat mock response");
  await playground.getByLabel("Pretrained mode", { exact: true }).selectOption("base");
  await playground.getByRole("textbox", { name: "Pretrained model prompt" }).fill("A gene is");
  await playground.getByRole("button", { name: "Run pretrained model", exact: true }).click();
  await expect(page.getByLabel("Pretrained model response")).toContainText("base mock response");
  expect(requests.map(request => request.mode)).toEqual(["chat", "base"]);
  expect(requests.map(request => request.prompt)).toEqual(["Explain genes briefly.", "A gene is"]);
  expect(trainingWrites).toEqual([]);
  await expect(page.locator(".scene canvas")).toBeVisible();
});
}
