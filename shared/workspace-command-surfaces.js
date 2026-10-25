import {workspaceSettingsDestinations} from './workspace-settings-destinations.js';
import {tools} from './examples.js';
import {researchProjects} from './research-examples.js';
import {workspaceMenuRoutes} from './workspace-menu-commands.js';
// Presentation destination only. Permissions and execution remain in the
// command registry/current committed reader; this table cannot execute a task.
const rows=[
 ['workspace.menu','modal','workspace-menu','open'],['settings.open','modal','commands','open'],['view.evidence-controls','ordinary','evidence','open'],
 ['workspace.open','ordinary','collection','open'],['view.collection','ordinary','collection','toggle'],
 ['automatic.open','ordinary','automatic','toggle'],['view.properties','ordinary','inspector','toggle'],
 ['history.open','ordinary','history','open'],['export.open','modal','export','open'],
 ...['design.open','models.open','protein.open','research.open','models.pretrained','models.train','models.generate','protein.existing','protein.similarity','protein.predict',...tools.map(([id])=>'design.'+id),...researchProjects.map(([id])=>'research.'+id)].map(id=>[id,'ordinary','tool','open']),
 ...['workspace.new','workspace.rename','workspace.import','commands.open','layout.arrange','view.scene-controls','workspace.status','tracks.open','view.features','annotations.open','recovery.open','account.open','share.open','help.hints'].map(id=>[id,'modal',id,'open']),
 ...['view.dock','view.dock.toggle','view.conventional','edit.advanced'].map(id=>[id,'persistent','dock',id==='view.dock.toggle'?'toggle':'open']),
 ...workspaceSettingsDestinations.map(({id,panel})=>[id,['collection','automatic','history'].includes(panel)?'ordinary':'modal',panel,'open'])
];
const surfaces=new Map(rows.map(([command,kind,id,intent])=>[command,Object.freeze({kind,id,intent})]));
export const ordinarySurfaceIds=Object.freeze(['collection','automatic','inspector','tool','history','evidence']);
export function workspaceCommandSurface(id){return surfaces.get(id)||null;}
export function workspacePanelSurface(panel){return workspaceCommandSurface(workspaceMenuRoutes.find(row=>row.prop==='onActivatePanel'&&row.args?.[0]===panel)?.id);}
