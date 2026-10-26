// Use the shared visible command surface in both workspace presentations.
// Exact labels only; no direct application invocation or hidden-menu clicks.
export async function invokeWorkspaceCommand(page,label,query=label){
 await page.getByRole('combobox',{name:'Search genome',exact:true}).focus();
 await page.keyboard.press('Control+k');
 const palette=page.getByRole('dialog',{name:'Command palette',exact:true});
 await palette.getByRole('searchbox',{name:'Search commands',exact:true}).fill(query);
 await palette.getByRole('button',{name:label,exact:true}).click();
}
