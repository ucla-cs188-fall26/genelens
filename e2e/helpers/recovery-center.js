import {expect} from '@playwright/test';
// Deliberate visible handoff to the existing exact operation controls. Their
// original payload/confirmation/retry assertions remain in the calling test.
export async function inspectOriginalRecoveryControls(dialog){
 await expect(dialog).toBeVisible();const entry=dialog.getByRole('button',{name:'Inspect original recovery controls',exact:true});
 if(await entry.count()&&await entry.getAttribute('aria-expanded')!=='true')await entry.click();
 await expect(dialog.getByRole('region',{name:'Original recovery controls',exact:true})).toBeVisible();
}
