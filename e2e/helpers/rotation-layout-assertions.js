import {expect} from '@playwright/test';
export async function expectReadableRotation(page,dialog){
 const field=dialog.getByRole('slider',{name:'Rotate DNA',exact:true});await expect(field).toBeVisible();
 const geometry=await field.evaluate(node=>{const label=node.closest('label'),dialog=node.closest('[role="dialog"]'),text=[...label.childNodes].find(child=>child.nodeType===Node.TEXT_NODE&&child.textContent.includes('Rotation')),range=document.createRange();range.selectNodeContents(text);const box=value=>{const r=value.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};return {textRects:[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom})),field:box(node),dialog:box(dialog),viewport:{width:innerWidth,height:innerHeight}};});
 expect(geometry.textRects).toHaveLength(1);expect(geometry.field.width).toBeGreaterThan(0);
 for(const rect of [geometry.field,...geometry.textRects]){expect(rect.left).toBeGreaterThanOrEqual(geometry.dialog.left);expect(rect.right).toBeLessThanOrEqual(geometry.dialog.right);expect(rect.left).toBeGreaterThanOrEqual(0);expect(rect.right).toBeLessThanOrEqual(geometry.viewport.width);expect(rect.top).toBeGreaterThanOrEqual(0);expect(rect.bottom).toBeLessThanOrEqual(geometry.viewport.height);}
 return geometry;
}
