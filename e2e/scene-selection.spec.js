import { test, expect } from "@playwright/test";

test("drag actual 3D base meshes to highlight DNA and annotate the selected range", async ({ page }) => {
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/");
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  await page.getByRole("button", { name: "Toggle sequence dock" }).click();
  await page.getByRole("button",{name:"Bases",exact:true}).click();
  await page.getByRole("button",{name:"Select DNA in 3D",exact:true}).click();
  await expect(page.getByRole("button",{name:"Select DNA in 3D",exact:true})).toContainText("Selecting DNA");
  const canvas=page.locator(".scene canvas"), bounds=await canvas.boundingBox();
  const dock=await page.locator('.studio-bottom-dock').boundingBox();
  const safeCenterY=bounds.y+bounds.height/2-(dock?.height||0)/2;
  const highlighted=page.locator(".inline-annotation-controls small:visible").filter({hasText:/^\d+ bases highlighted$/});
  const works=await (await page.request.get('/api/workspaces')).json();
  const opened=await (await page.request.get(`/api/workspaces/${works[0].id}`)).json();
  const editableStart=opened.state.start+1,editableEnd=opened.state.start+opened.state.sequence.length;
  let hit;
  // Find a real rendered bond near the helix center. No mocked scene events or
  // programmatic selection: hover confirms R3F raycasting actually hit a base.
  for(const dy of [0,-6,6,-12,12,-20,20]){
    for(let dx=-36;dx<=36;dx+=4){
      const position={x:bounds.x+bounds.width/2+dx,y:safeCenterY+dy};
      await page.mouse.move(position.x,position.y);
      // React hover updates settle on a frame; do not mistake the previous
      // pointer's tooltip for a hit at these new coordinates.
      await page.waitForTimeout(350); // Intentional 300 ms hover stillness.
      const kind=await page.locator(".molecule-tooltip > span").textContent({timeout:150}).catch(()=>"");
      const description=await page.locator(".molecule-tooltip small").first().textContent({timeout:150}).catch(()=>"");
      const coordinate=Number(description.replaceAll(",","").match(/:(\d+)/)?.[1]);
      if(kind.trim()==="Base pair"&&coordinate>=editableStart&&coordinate<=editableEnd){
        hit=position;break;
      }
    }
    if(hit)break;
  }
  expect(hit,"A real instanced base bond must be raycast-hit").toBeTruthy();
  await page.mouse.move(hit.x,hit.y);
  await page.mouse.down();
  await page.mouse.move(hit.x+100,hit.y,{steps:12});
  await page.mouse.up();
  await expect(highlighted).toHaveText(/\d+ bases highlighted/);
  await expect.poll(async () => Number((await highlighted.textContent()).match(/\d+/)?.[0] || 0)).toBeGreaterThan(1);
  const count=Number((await highlighted.textContent()).match(/\d+/)[0]);
  expect(count).toBeGreaterThan(1);
  const editor=page.getByRole("textbox",{name:"Edit DNA bases directly"});
  const selected=await editor.evaluate(element=>({start:element.selectionStart,end:element.selectionEnd}));
  expect(selected.end-selected.start).toBe(count);
  await page.getByRole("textbox",{name:"Name highlighted DNA annotation"}).fill("3D dragged annotation");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  const annotationSaved=page.waitForResponse(response=>{
    if(!response.url().endsWith("/events")||response.request().method()!=="POST")return false;
    return response.request().postDataJSON()?.type==="annotation";
  });
  await page.getByRole("button",{name:"Annotate highlight",exact:true}).click();
  const response=await annotationSaved;
  expect(response.ok(),await response.text()).toBeTruthy();
  await expect(page.getByRole("textbox",{name:"Name highlighted DNA annotation"})).toHaveValue("");
  await expect(page.locator(".save-state")).toContainText("all changes saved");
  expect(errors).toEqual([]);
});
