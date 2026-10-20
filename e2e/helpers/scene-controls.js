import {expect} from '@playwright/test';

/** Invoke the original control through the deliberate short-screen UI, if needed. */
export async function withSceneControl(page,name,action=control=>control.click()){
 const dialog=page.getByRole('dialog',{name:'Scene controls',exact:true});
 let opened=false;
 let control=page.getByRole('button',{name,exact:true});
 if(!await control.isVisible()){
  const opener=page.locator('.short-scene-hud').getByRole('button',{name:'Scene controls',exact:true});
  await expect(opener).toBeVisible();await opener.click();await expect(dialog).toBeVisible();opened=true;
  control=dialog.getByRole('button',{name,exact:true});
 }
 await expect(control).toBeVisible();const result=await action(control);
 // A control may intentionally open another canonical dialog. Never close that.
 if(opened&&await dialog.isVisible())await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 return result;
}
