import {expect} from '@playwright/test';

// Test-only UI reader. Uses native disclosure/buttons and rendered original
// values; never reads React/application state, injects events, or changes science.
const pageButton=(root,name)=>root.getByRole('button',{name,exact:true});
const rowList=root=>root.locator(':scope > ol > li[data-original-metadata-index]');
const status=root=>root.locator(':scope > p[role="status"]').filter({hasText:/^Type: /});

function primitive(type,text){
 if(type==='string')return text;
 if(type==='null'){expect(text).toBe('null');return null;}
 if(type==='undefined'){expect(text).toBe('undefined');return undefined;}
 if(type==='boolean'){expect(['true','false']).toContain(text);return text==='true';}
 if(type==='number'){const value=Number(text);expect(text.length).toBeGreaterThan(0);expect(!Number.isNaN(value)||text==='NaN').toBe(true);return value;}
 if(type==='bigint')return BigInt(text);
 throw Error('Unsupported original primitive type '+type);
}

async function descriptor(root){
 await expect(status(root)).toHaveCount(1);const text=await status(root).textContent(),match=text.match(/^Type: (\w+)\. .*Page (\d+) of (\d+)\.$/);
 expect(match,'actual original value type/page status').not.toBeNull();
 return {type:match[1],page:Number(match[2])-1,pages:Number(match[3]),length:Number(text.match(/(\d+) original (?:array occurrences|own fields)/)?.[1]??0)};
}

async function goPage(root,page){
 if(await pageButton(root,'First metadata page').isEnabled())await pageButton(root,'First metadata page').click();
 for(let index=0;index<page;index++){await expect(pageButton(root,'Next metadata page')).toBeEnabled();await pageButton(root,'Next metadata page').click();}
 expect((await descriptor(root)).page).toBe(page);
}

async function fieldName(root){
 const section=root.locator('section[aria-label="Full original field name"]');await expect(section).toHaveCount(1);let name='';
 const previous=section.getByRole('button',{name:'Previous field-name chunk',exact:true}),next=section.getByRole('button',{name:'Next field-name chunk',exact:true});
 while(await previous.isEnabled())await previous.click();
 for(;;){name+=await section.locator('pre').textContent();if(!(await next.isEnabled()))break;await next.click();}
 return name;
}

async function readCurrent(root,depth){
 await goPage(root,0);const info=await descriptor(root);
 if(info.type!=='array'&&info.type!=='object'){
  let text='';for(let page=0;page<info.pages;page++){expect((await descriptor(root)).page).toBe(page);await expect(root.locator(':scope > pre')).toHaveCount(1);text+=await root.locator(':scope > pre').textContent();if(page+1<info.pages)await pageButton(root,'Next metadata page').click();}
  return primitive(info.type,text);
 }
 const result=info.type==='array'?[]:{};
 for(let page=0;page<info.pages;page++){
  await goPage(root,page);const rows=rowList(root),count=Math.min(100,Math.max(0,info.length-page*100));await expect(rows).toHaveCount(count);
  expect(await rows.evaluateAll(nodes=>nodes.map(node=>Number(node.getAttribute('data-original-metadata-index'))))).toEqual(Array.from({length:count},(_,index)=>page*100+index));
  for(let index=0;index<count;index++){
   const row=rows.nth(index),button=row.getByRole('button'),label=await button.textContent(),context=await row.locator(':scope > span').textContent(),type=context.match(/^\s*·\s*(\w+)/)?.[1],code=row.locator('code');
   let key=info.type==='array'?String(page*100+index):label.slice('Inspect '.length),value;
   const fullKey=/\(\d+ code units; inspect full key\)$/.test(label),truncated=context.includes('(truncated preview; Inspect for complete original)');
   if(await code.count()===1&&!truncated&&!fullKey){const text=await code.textContent();value=primitive(type,type==='string'&&text==='""'&&context.endsWith(' (empty string)')?'':text);}
   else{
    await button.click();await expect(root.locator('nav[aria-label="Original metadata path"] > span')).toHaveText(new RegExp(`^${depth+1} levels;`));
    const originalKey=await fieldName(root);if(info.type==='array')expect(originalKey).toBe(key);else key=originalKey;
    value=await readCurrent(root,depth+1);await pageButton(root,'Parent metadata value').click();await expect(root.locator('nav[aria-label="Original metadata path"] > span')).toHaveText(new RegExp(`^${depth} levels;`));await goPage(root,page);
   }
   Object.defineProperty(result,key,{value,enumerable:true,writable:true,configurable:true});
  }
 }
 if(info.type==='array')expect(result).toHaveLength(info.length);else expect(Object.keys(result)).toHaveLength(info.length);
 return result;
}

export async function readOriginalMetadataFieldText(inspector,name){
 const root=inspector.locator('summary').filter({hasText:/^Source feature details$/}).locator('..');await expect(root).toHaveCount(1);
 // Resolve the CURRENT native action, rather than trust an earlier open
 // attribute across a selected-owner reset. No forced or repeated toggle.
 await root.locator(':scope:not([open]) > summary').or(pageButton(root,'Metadata root')).click();
 const path=root.locator('nav[aria-label="Original metadata path"] > span');await expect(path).toHaveCount(1);
 if(!/^0 levels;/.test(await path.textContent()))await pageButton(root,'Metadata root').click();
 await expect(path).toHaveText(/^0 levels;/);
 const field=pageButton(root,'Inspect '+name);for(;;){if(await field.count()===1)break;await expect(pageButton(root,'Next metadata page')).toBeEnabled();await pageButton(root,'Next metadata page').click();}
 await field.click();await expect(root.locator('nav[aria-label="Original metadata path"] > span')).toHaveText(/^1 levels;/);expect(await fieldName(root)).toBe(name);
 const value=await readCurrent(root,1);return typeof value==='string'?value:value===undefined?'undefined':JSON.stringify(value,null,2);
}
