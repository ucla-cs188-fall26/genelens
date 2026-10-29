import {expect} from '@playwright/test';

export async function expectStructuralNumericLayout(field){
 const layout=await field.evaluate(element=>{
  const label=element.closest('label'),text=[...label.childNodes].find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent.trim()),range=element.ownerDocument.createRange();
  if(!text)throw Error('The numeric control requires a visible label.');
  range.selectNodeContents(text);const caption=range.getBoundingClientRect(),input=element.getBoundingClientRect();
  return {inputTop:input.top,textBottom:caption.bottom,height:input.height};
 });
 expect(layout.inputTop).toBeGreaterThanOrEqual(layout.textBottom+4);
 expect(layout.height).toBeGreaterThanOrEqual(44);
}
