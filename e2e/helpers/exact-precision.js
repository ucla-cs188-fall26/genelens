import {expect} from '@playwright/test';

export async function openExactPrecision(page){
 const details=page.locator('.exact-tools details.exact-precision'),summary=details.locator('summary');
 await expect(summary).toHaveText('Precision selection');
 if(await details.getAttribute('open')===null)await summary.click();
 await expect(details).toHaveAttribute('open','');
}
