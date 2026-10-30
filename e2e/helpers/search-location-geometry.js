export async function searchLocationGeometry(page){
 const input=page.getByRole('combobox',{name:'Search genome',exact:true});
 await input.focus();await input.press('ArrowLeft');
 return input.evaluate(node=>{
  const form=node.closest('.search-form'),query=node.closest('.search-query'),label=form.querySelector('[data-current-location]'),topbar=form.closest('.topbar');
  const rect=value=>{const r=value.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
  const formRect=rect(form),inputRect=rect(node),queryRect=rect(query),labelRect=rect(label),topbarRect=rect(topbar);
  const range=document.createRange();range.selectNodeContents(label);const glyphRect=rect(range);range.detach();
  const style=getComputedStyle(node),outlineWidth=parseFloat(style.outlineWidth)||0,outlineOffset=parseFloat(style.outlineOffset)||0;
  const outlineTop={top:inputRect.top-outlineOffset-outlineWidth,bottom:inputRect.top-outlineOffset};
  const focusPaint=[['input',node,inputRect],['form',form,formRect]].map(([owner,element,bounds])=>{const css=getComputedStyle(element),width=parseFloat(css.outlineWidth)||0,offset=parseFloat(css.outlineOffset)||0;return {owner,style:css.outlineStyle,color:css.outlineColor,width,offset,top:{top:bounds.top-offset-width,bottom:bounds.top-offset},bottom:{top:bounds.bottom+offset,bottom:bounds.bottom+offset+width}};}).filter(paint=>paint.style!=='none'&&paint.width>0&&paint.color!=='transparent'&&paint.color!=='rgba(0, 0, 0, 0)');
  const issues=[];
  // Horizontal ellipsis is intentional; this proof concerns vertical clipping
  // and actual focus paint crossing the location text, not hidden source text.
  for(const [name,bounds]of [['viewport',{top:0,bottom:innerHeight}],['topbar',topbarRect],['form',formRect],['query',queryRect]])if(glyphRect.top<bounds.top-.5||glyphRect.bottom>bounds.bottom+.5)issues.push('location glyph vertically outside '+name);
  if(glyphRect.bottom>inputRect.top+.5&&glyphRect.top<inputRect.bottom-.5)issues.push('location glyph intersects Search input');
  if(style.outlineStyle!=='none'&&outlineWidth>0&&glyphRect.bottom>outlineTop.top+.5&&glyphRect.top<outlineTop.bottom-.5)issues.push('location glyph intersects Search focus outline');
  if(!node.matches(':focus-visible')||!focusPaint.length)issues.push('keyboard Search has no visible focus outline');
  for(const paint of focusPaint)if(paint.owner==='form')for(const band of [paint.top,paint.bottom])if(glyphRect.bottom>band.top+.5&&glyphRect.top<band.bottom-.5)issues.push('location glyph intersects combined Search focus outline');
  return {formRect,inputRect,queryRect,labelRect,topbarRect,glyphRect,outline:{style:style.outlineStyle,width:outlineWidth,offset:outlineOffset,top:outlineTop,focusVisible:node.matches(':focus-visible')},focusPaint,issues};
 });
}
