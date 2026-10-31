/** Read-only source inventory. Never imports/executes an application component,
 * opens a browser, resolves permissions or certifies runtime/current identity. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import {workspaceSurfaceFamilies,workspaceHostRoots} from '../../shared/workspace-surface-inventory.js';
import {workspaceCommands} from '../../shared/workspace-command-registry.js';
import {workspaceMenuRoutes} from '../../shared/workspace-menu-commands.js';
import {tools} from '../../shared/examples.js';
import {researchProjects} from '../../shared/research-examples.js';
const {parse}=createRequire(import.meta.url)('@babel/parser');
const rootURL=new URL('../../',import.meta.url),native=new Set(['button','input','select','textarea','summary','details','a']),handlers=/^on[A-Z]/;
const sha=source=>createHash('sha256').update(source).digest('hex'),name=node=>node?.type==='JSXIdentifier'?node.name:node?.type==='JSXMemberExpression'?name(node.object)+'.'+name(node.property):null;
const children=node=>Object.entries(node).filter(([key])=>!['loc','start','end','extra','comments','tokens'].includes(key)).flatMap(([,value])=>Array.isArray(value)?value.filter(item=>item&&typeof item==='object'&&item.type):value&&typeof value==='object'&&value.type?[value]:[]);
const literal=node=>node?.type==='StringLiteral'||node?.type==='BooleanLiteral'||node?.type==='NumericLiteral'?node.value:node?.type==='JSXExpressionContainer'?literal(node.expression):undefined;
function menuId(node){if(node?.type!=='CallExpression'||node.callee?.name!=='menuRoute')return null;const [prop,...args]=node.arguments,values=args.map(literal),matches=workspaceMenuRoutes.filter(row=>row.prop===literal(prop)&&(!row.args||row.args.length===args.length&&row.args.every((value,index)=>Object.is(value,values[index]))));return matches.length===1?matches[0].id:null;}
export async function inventoryWorkspaceControls({root=rootURL,maxFiles=1024,maxSourceBytes=16*1024*1024,maxTotalBytes=48*1024*1024}={}){
 const base=root instanceof URL?root:pathToFileURL(path.resolve(root)+path.sep),queue=[...new Set([...workspaceHostRoots,...workspaceSurfaceFamilies.flatMap(family=>family.roots)])],files=new Map(),boundaries=[],controls=[];let totalBytes=0;
 for(let index=0;index<queue.length;index++){
  const file=queue[index];if(files.has(file))continue;if(files.size>=maxFiles)throw Error('Source file cap exceeded; inventory incomplete.');
  let bytes;try{bytes=await readFile(new URL(file,base));}catch(error){boundaries.push({file,status:'OPEN',kind:'unreadable-root-or-import',detail:error.code||error.message});continue;}
  totalBytes+=bytes.length;if(bytes.length>maxSourceBytes||totalBytes>maxTotalBytes)throw Error('Source byte cap exceeded; inventory incomplete.');
  const source=bytes.toString('utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),record={path:file,sha256:sha(bytes),bytes:bytes.length,imports:[],controls:[],nativeFactories:0};files.set(file,record);
  const text=node=>node?source.slice(node.start,node.end):null,attr=(node,key)=>node.openingElement?.attributes.find(item=>item.type==='JSXAttribute'&&name(item.name)===key);
  function dependency(specifier,kind,offset){
   if(typeof specifier!=='string'){boundaries.push({file,offset,kind:'nonliteral-'+kind,status:'OPEN',expression:specifier});return;}
   if(!specifier.startsWith('.')){boundaries.push({file,offset,kind:'external-module',specifier,status:'OPEN',reason:'External controls/native implementation not traversed; icons and renderer/DOM internals are not assumed inert.'});return;}
   const url=new URL(specifier,new URL(file,base)),relative=path.relative(fileURLToPath(base),fileURLToPath(url)).split(path.sep).join('/');
   if(!/^(src|shared)\/.+\.(jsx?|mjs)$/.test(relative)){boundaries.push({file,offset,kind:'outside-frontend-closure',specifier,status:'OPEN'});return;}
   record.imports.push(relative);if(!queue.includes(relative))queue.push(relative);
  }
  const factoryAliases=new Set(['createElement']);for(const item of ast.program.body)if(item.type==='ImportDeclaration'&&item.source.value==='react')for(const spec of item.specifiers)if(spec.imported?.name==='createElement')factoryAliases.add(spec.local.name);
  function visit(node,ancestors=[]){
   if(node.type==='ImportDeclaration'||node.type==='ExportNamedDeclaration'||node.type==='ExportAllDeclaration'){if(node.source)dependency(node.source.value,'static-import',node.start);}
   if(node.type==='CallExpression'&&node.callee?.type==='Import'){const argument=node.arguments[0];dependency(argument?.type==='StringLiteral'?argument.value:{expression:text(argument)},'dynamic-import',node.start);}
   if(node.type==='JSXElement'){
    const tag=name(node.openingElement.name),isNative=tag&&tag[0]===tag[0].toLowerCase(),attrs=node.openingElement.attributes,interactive=isNative&&(native.has(tag)||attrs.some(item=>item.type==='JSXAttribute'&&(handlers.test(name(item.name)||'')||name(item.name)==='tabIndex'))||attrs.some(item=>item.type==='JSXSpreadAttribute'));
    if(!isNative)boundaries.push({file,offset:node.start,end:node.end,kind:'custom-component-template',component:tag,status:'OPEN',reason:'Imported/local component source is scanned when reachable; runtime computed component identity and external native output remain unproved.'});
    if(interactive){
     const setting=[node,...ancestors.slice().reverse()].find(item=>item.type==='JSXElement'&&name(item.openingElement.name)==='SettingsControl'),settingId=setting?literal(attr(setting,'id')?.value):undefined;
     const route=attrs.filter(item=>item.type==='JSXSpreadAttribute').map(item=>menuId(item.argument)).find(Boolean)||literal(attr(node,'data-workspace-command')?.value),field=literal(attr(node,'data-settings-control')?.value),candidate=typeof settingId==='string'?settingId:typeof field==='string'?field:typeof route==='string'?route:null;
     const descriptor=workspaceCommands.find(command=>command.id===candidate),dynamic=ancestors.filter(item=>item.type==='CallExpression'&&item.callee?.type==='MemberExpression'&&['map','flatMap'].includes(item.callee.property?.name)).map(item=>({start:item.start,end:item.end,collection:text(item.callee.object)}));
     const attrsByName=Object.fromEntries(attrs.filter(item=>item.type==='JSXAttribute').map(item=>[name(item.name),text(item.value)]));
     const id=file+'#'+node.start+':'+node.end,row={id,file,sourceSha256:record.sha256,start:node.start,end:node.end,line:node.loc.start.line,column:node.loc.start.column,tag,label:literal(attr(node,'aria-label')?.value)||node.children.filter(item=>item.type==='JSXText').map(item=>item.value).join(' ').replace(/\s+/g,' ').trim()||null,attributes:attrsByName,spreads:attrs.filter(item=>item.type==='JSXSpreadAttribute').map(item=>text(item.argument)),dynamicTemplates:dynamic,conditions:ancestors.filter(item=>['ConditionalExpression','LogicalExpression'].includes(item.type)).map(item=>({start:item.start,end:item.end,expression:text(item.type==='ConditionalExpression'?item.test:item.left)})),candidateId:candidate,unresolvedSettingsId:setting&&typeof settingId!=='string'?text(attr(setting,'id')?.value):null,registryDeclared:!!descriptor,studioRoute:descriptor?.path||null,immersiveRoute:descriptor?.path||null,routeEvidence:'OPEN: source declaration only; live handler/permission/focus/activation budget not certified',inputScope:descriptor?.scope||'OPEN: review actual handler and owner',persistence:descriptor?.persistence||'OPEN: review actual writer/result/source contract',permission:{declared:descriptor?.permission??null,disabledExpression:attrsByName.disabled??null,verified:false},runtimeIdentity:'OPEN: source template is not current record identity',status:'OPEN',acceptance:false};
     controls.push(row);record.controls.push(id);
    }
   }
   if(node.type==='CallExpression'&&(node.callee?.type==='MemberExpression'&&node.callee.property?.name==='createElement'||node.callee?.type==='Identifier'&&factoryAliases.has(node.callee.name))){
    const tag=literal(node.arguments[0]);record.nativeFactories++;boundaries.push({file,offset:node.start,end:node.end,kind:typeof tag==='string'?'native-factory-template':'computed-component-factory',tag:typeof tag==='string'?tag:null,propsExpression:text(node.arguments[1]),typeExpression:text(node.arguments[0]),status:'OPEN',reason:'Factory template retained; native/custom type and generated props require explicit owner/action review.'});
   }
   for(const child of children(node))visit(child,[...ancestors,node]);
  }
  visit(ast);
 }
 function reachable(roots){const result=new Set(),todo=[...roots];while(todo.length){const file=todo.pop();if(result.has(file))continue;result.add(file);todo.push(...(files.get(file)?.imports||[]));}return result;}
 const families=workspaceSurfaceFamilies.map(family=>{const closure=reachable(family.roots);return {...family,reachableFiles:[...closure].sort(),controlTemplateIds:controls.filter(row=>closure.has(row.file)).map(row=>row.id),openBoundaries:boundaries.filter(row=>closure.has(row.file)).length,coverage:'OPEN: import reachability and native templates, not family parity'};});
 return {schema:'biolens-workspace-control-source-inventory-v1',diagnosticOnly:true,acceptance:false,completeRuntimeParity:false,root:String(base),sourceFiles:[...files.values()],totalBytes,families,controls,boundaries,dynamicDomains:{optimizerModes:tools.map(([id,label])=>({id,label})),researchProjects:researchProjects.map(([id,label])=>({id,label})),registeredTasks:workspaceCommands.filter(row=>/^(models|protein|design|research)\./.test(row.id)).map(row=>({id:row.id,label:row.label})),tracks:'OPEN: actual canonical source+version+record/overlay membership, never just array position',profiles:'OPEN: verified library SHA+profile ID+current filter/page; no auto-selection'},limits:{maxFiles,maxSourceBytes,maxTotalBytes},exclusions:['External module controls and renderer/browser internals are explicit boundaries.','Computed component/createElement factories are retained as OPEN, not counted as proven native controls.','Runtime map cardinality, current permissions, source membership, CSS visibility, keyboard and browser behavior are not inferred.','Imperative DOM created outside React/native factory syntax and event listeners require separate review.']};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--output'&&path.isAbsolute(args[1])&&args[1].endsWith('.json')))throw Error('Expected --output absolute-path.json, or no arguments for stdout.');
  const inventory=await inventoryWorkspaceControls(),output=JSON.stringify(inventory,null,2)+'\n';if(Buffer.byteLength(output)>32*1024*1024)throw Error('32MiB output cap exceeded; inventory incomplete.');
  if(args.length){await writeFile(args[1],output,{encoding:'utf8',flag:'wx'});process.stdout.write(JSON.stringify({output:args[1],sha256:sha(output),bytes:Buffer.byteLength(output),families:inventory.families.length,sourceFiles:inventory.sourceFiles.length,controls:inventory.controls.length,boundaries:inventory.boundaries.length,acceptance:false})+'\n');}else process.stdout.write(output);
 }catch(error){process.stderr.write('Inventory incomplete: '+error.message+'\n');process.exitCode=1;}
}
