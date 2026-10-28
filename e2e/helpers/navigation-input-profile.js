import {expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './workspace-command.js';
// Exercise the actual visible actor-local setting; never seed a hidden gesture default.
export async function chooseNavigationInput(page,profile='mouse',direction='system'){
 await invokeWorkspaceCommand(page,'Scene controls');
 const dialog=page.getByRole('dialog',{name:'Scene controls',exact:true});await expect(dialog).toBeVisible();
 const input=dialog.getByRole('combobox',{name:'Navigation input profile',exact:true}),scroll=dialog.getByRole('combobox',{name:'Scroll direction',exact:true});
 await expect(input).toBeEnabled();await input.selectOption(profile);await expect(input).toHaveValue(profile);
 await scroll.selectOption(direction);await expect(scroll).toHaveValue(direction);
 await dialog.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).toHaveCount(0);
}
