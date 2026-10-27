import {expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './workspace-command.js';

// Both presentations use the original live save subscription. Immersive keeps
// the clean footer hidden, so inspect its visible status command instead.
export async function expectWorkspaceSaved(page,layout){
 if(layout!=='immersive'){
  await expect(page.locator('.save-state')).toContainText('all changes saved');
  return;
 }
 await invokeWorkspaceCommand(page,'Workspace save and synchronization status');
 const dialog=page.getByRole('dialog',{name:'Workspace save and synchronization status',exact:true});
 await expect(dialog.getByLabel('Workspace save status',{exact:true})).toContainText('all changes saved');
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();
 await expect(dialog).toHaveCount(0);
}
