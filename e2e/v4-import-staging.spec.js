import {test,expect} from '@playwright/test';
import {invokeWorkspaceCommand} from './helpers/workspace-command.js';

async function setup(page,mode){
  const {user}=await (await page.request.post('/api/auth/guest',{data:{}})).json();const created=await (await page.request.post('/api/workspaces',{data:{name:'Import staging acceptance'}})).json();
  const response=await page.request.post(`/api/workspaces/${created.id}/events`,{data:{id:crypto.randomUUID(),revision:created.revision,type:'load',payload:{genome:'custom',chrom:'fixture',start:0,sequence:'ACGT'.repeat(24),source:'SIMULATED',tracks:[]}}});expect(response.ok(),await response.text()).toBeTruthy();
  const read=async()=>(await page.request.get(`/api/workspaces/${created.id}`)).json(),initial=await read(),writes=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(request.method()==='POST')writes.push({path:new URL(request.url()).pathname,body:request.postDataJSON()});});
  await page.addInitScript(id=>{localStorage.setItem('biolens:hints-dismissed','1');localStorage.setItem('biolens:resume:'+id.user,JSON.stringify({workspaceId:id.workspace}));},{user:user.id,workspace:created.id});
  await page.goto('/');await expect(page.locator('.scene canvas')).toHaveAttribute('data-interaction-ready','true');await page.getByRole('group',{name:'Workspace layout'}).getByRole('button',{name:mode,exact:true}).click();
  await invokeWorkspaceCommand(page,'Import sequence, tracks or project');
  const dialog=page.getByRole('dialog',{name:'Import into BioLens',exact:true});await expect(dialog).toBeVisible();
  const mutations=()=>writes.filter(item=>/\/events$|\/import-tracks$|\/workspaces(?:\/import)?$|\/optimize\/|\/research\/|\/train$|\/generate$|\/computation-policies$|\/alphafold\/(jobs|similarity)$/.test(item.path));
  return {dialog,read,initial,writes,errors,mutations};
}
async function apply(f,page,expectedText){
  const pending=page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/import-tracks')&&response.request().method()==='POST');
  await f.dialog.getByRole('button',{name:'Attach 1 evidence record',exact:true}).click();const response=await pending;expect(response.ok(),await response.text()).toBeTruthy();await expect(f.dialog).toHaveCount(0);
  const mutations=f.mutations();expect(mutations).toHaveLength(1);expect(mutations[0].body.text).toBe(expectedText);expect(mutations[0].body.format).toBe('bed');const current=await f.read();expect(current.state.sequence).toBe(f.initial.state.sequence);expect(current.events.filter(event=>event.type==='edit')).toEqual([]);expect(f.errors).toEqual([]);return current;
}
for(const mode of ['Studio','Immersive']){
  test(`${mode}: paste, file and drop automatically stage without mutation; explicit import applies only final records`,async({page})=>{
    const f=await setup(page,mode),format=f.dialog.getByRole('combobox',{name:'Import format',exact:true}),content=f.dialog.getByRole('textbox',{name:'Import content',exact:true});
    const fastaButton=f.dialog.getByRole('button',{name:'Create 2 workspaces',exact:true}),button=f.dialog.getByRole('button',{name:'Attach 1 evidence record',exact:true});
    await expect(format).toHaveValue('auto');await content.fill('>alpha\nACGTRYN\n>beta\nTTN');await expect(fastaButton).toBeEnabled();await expect(f.dialog).toContainText('2 sequence(s), 10 bases');expect(f.mutations()).toEqual([]);
    // Misleading filename must not establish parser or assembly. Content does.
    const gff='##gff-version 3\nfixture\tsynthetic\texon\t1\t5\t.\t+\t.\tID=from-file';
    await f.dialog.getByLabel('Choose import file',{exact:true}).setInputFiles({name:'not-a-fasta.fa',mimeType:'text/plain',buffer:Buffer.from(gff)});await expect(content).toHaveValue(gff);await expect(button).toBeEnabled();await expect(f.dialog).toContainText('detected · GFF3');await expect(f.dialog).toContainText('1 intervals');expect(f.mutations()).toEqual([]);
    // Browser DataTransfer fixture exercises the actual drop handler; this is
    // not a claim about native OS drag delivery on every platform.
    const bed='fixture\t12\t18\tdropped-record\t0\t+';await f.dialog.getByRole('region',{name:'Import staging area',exact:true}).evaluate((node,text)=>{const data=new DataTransfer();data.items.add(new File([text],'misleading.gtf',{type:'text/plain'}));node.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));},bed);
    await expect(content).toHaveValue(bed);await expect(button).toBeEnabled();await expect(f.dialog).toContainText('detected · BED');expect(f.mutations()).toEqual([]);expect((await f.read()).state).toEqual(f.initial.state);
    const result=await apply(f,page,bed);expect(result.state.tracks.flatMap(track=>track.features).map(record=>[record.name,record.start,record.end])).toEqual([['dropped-record',12,18]]);
  });
  test(`${mode}: manual format remains owned, ambiguous content waits, and superseded previews cannot apply`,async({page})=>{
    const f=await setup(page,mode),format=f.dialog.getByRole('combobox',{name:'Import format',exact:true}),content=f.dialog.getByRole('textbox',{name:'Import content',exact:true}),button=f.dialog.getByRole('button',{name:'Attach 1 evidence record',exact:true});
    await format.selectOption('fasta');await content.fill('fixture\t0\t8');await expect(f.dialog.getByRole('alert')).toContainText('FASTA requires');await expect(format).toHaveValue('fasta');await expect(button).toHaveCount(0);expect(f.mutations()).toEqual([]);
    const ambiguous='fixture\t0\t12\tdeclared-BED12\t0\t+\t0\t12\t0\t1\t12\t0';await format.selectOption('auto');await content.fill(ambiguous);await expect(f.dialog).toContainText('ambiguous');await expect(button).toHaveCount(0);
    await format.selectOption('bed');await expect(button).toBeEnabled();await expect(f.dialog).toContainText('Explicit BED parser');
    await content.fill('fixture\tbad\t12');await expect(button).toHaveCount(0);await expect(f.dialog.getByRole('alert')).toContainText('BED coordinates must be integer');expect(f.mutations()).toEqual([]);
    const final='fixture\t20\t24\tlatest-record';await content.fill('fixture\t30\t34\tsuperseded');await content.fill(final);await expect(button).toBeEnabled();await expect(format).toHaveValue('bed');expect((await f.read()).state).toEqual(f.initial.state);
    const result=await apply(f,page,final);expect(result.state.tracks.flatMap(track=>track.features).map(record=>[record.name,record.start,record.end])).toEqual([['latest-record',20,24]]);
  });
}
