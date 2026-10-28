// Actual WorkspaceMenubar prop contract. Destinations select existing UI; they
// do not substitute Run/Apply or copy scientific form state.
const rows=[
 ['workspace.menu','onWorkspaceMenu'],['settings.open','onSettings'],['view.evidence-controls','onEvidenceControls'],
 ['workspace.new','onNew'],['workspace.rename','onRenameWorkspace'],['workspace.open','onOpenControls'],['workspace.import','onImport'],['workspace.copy','onCopy'],
 ['export.open','onExportCenter'],['export.workspace','onExportWorkspace'],['export.fasta','onExportFasta'],['export.annotations','onExportAnnotations'],['export.vcf','onExportVcf'],
 ['edit.dna','onEditDNA'],['edit.undo','onUndo',[false]],['edit.redo','onUndo',[true]],['recovery.open','onConflicts'],['edit.advanced','onAdvancedEditor'],
 ['history.open','onActivatePanel',['history']],['design.open','onActivatePanel',['analysis']],['models.open','onActivatePanel',['training']],['protein.open','onActivatePanel',['alphafold']],['research.open','onActivatePanel',['research']],
 ['collaboration.follow','onFollow'],['layout.studio','onRequestLayout',['studio']],['layout.immersive','onRequestLayout',['immersive']],
 ['commands.open','onCommands'],['layout.arrange','onArrange'],['view.frame','onFrame'],['view.head-on','onResetHeadOn'],['view.properties','onToggleProperties'],['view.dock.toggle','onToggleDock'],['view.collection','onToggleCollection'],['view.reverse','onReverseComplement'],['view.theme','onToggleTheme'],['view.motion','onToggleMotion'],['view.conventional','onConventional'],['layout.reset-immersive','onImmersive'],['view.features','onFeatures'],['view.scene-controls','onSceneControls'],['workspace.status','onWorkspaceStatus'],['automatic.open','onToggleAutomatic'],
 ['view.tool.orbit','onChooseTool',['orbit']],['view.tool.select','onChooseTool',['select']],
 ['annotate.select','onSelect'],['annotate.pin','onChooseTool',['pin']],['annotate.highlight','onChooseTool',['highlight']],['annotate.highlight.clicks','onHighlightClicks'],['annotate.text','onChooseTool',['text']],['annotate.draw','onChooseTool',['draw']],['annotate.view-sketch','onChooseTool',['view-sketch']],
 ['annotations.open','onAnnotations'],['activity.open','onActivity'],['help.tutorial','onTutorial'],['help.hints','onHints'],
];
export const workspaceMenuRoutes=Object.freeze(rows.map(([id,prop,args])=>Object.freeze({id,prop,...(args?{args:Object.freeze(args)}:{})})));
const byId=new Map(workspaceMenuRoutes.map(route=>[route.id,route]));
export function resolveWorkspaceMenuCommand(callbacks,id,args=[]){
 const route=byId.get(id),handler=route&&callbacks?.[route.prop];
 if(typeof handler!=='function')return null;
 return {id,handler,args:route.args||args}; // handler is the original reference.
}
export function createWorkspaceMenuCommandHandlers(callbacks){
 return Object.fromEntries(workspaceMenuRoutes.filter(route=>typeof callbacks?.[route.prop]==='function').map(route=>[route.id,({args=[]}={})=>{
  const target=resolveWorkspaceMenuCommand(callbacks,route.id,args);
  return Reflect.apply(target.handler,undefined,target.args);
 }]));
}
const reject=value=>({executed:false,reason:`No menu command is registered for ${String(value)}.`});
export function bindWorkspaceMenuCommands(execute){
 if(typeof execute!=='function')throw TypeError('A guarded workspace command executor is required.');
 const result={};
 for(const route of workspaceMenuRoutes)if(!route.args)result[route.prop]=(...args)=>execute(route.id,...args);
 result.onUndo=redo=>typeof redo==='boolean'?execute(redo?'edit.redo':'edit.undo'):reject(redo);
 result.onRequestLayout=layout=>['studio','immersive'].includes(layout)?execute('layout.'+layout):reject(layout);
 const panels={history:'history.open',analysis:'design.open',training:'models.open',alphafold:'protein.open',research:'research.open'};
 result.onActivatePanel=panel=>Object.hasOwn(panels,panel)?execute(panels[panel]):reject(panel);
 const tools={orbit:'view.tool.orbit',select:'view.tool.select',pin:'annotate.pin',highlight:'annotate.highlight',text:'annotate.text',draw:'annotate.draw','view-sketch':'annotate.view-sketch'};
 result.onChooseTool=tool=>Object.hasOwn(tools,tool)?execute(tools[tool]):reject(tool);
 return result;
}
