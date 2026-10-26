import React,{act} from 'react';
import {createRoot} from '@react-three/fiber';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {transform} from 'esbuild';
import {createMountedNativeHost} from './mounted-native-host.js';
const require=createRequire(import.meta.url),{parse}=require('@babel/parser');let sequence=0;

// Real components, hooks and settings context; only DOM output, shelf and icons
// are controlled boundaries. This is not CSS, focus or browser geometry proof.
export async function mountedChrome(name,props,run,{useProps=value=>value,wrap=(Component,value)=>React.createElement(Component,value),components=[],hostFactory=createMountedNativeHost,settingsProviderProps,componentExport='default',sourceTransform=source=>source}={}){
 const key='__mountedChrome'+(++sequence),host=hostFactory(),prior=globalThis.IS_REACT_ACT_ENVIRONMENT,env={create:host.create},cache=new Map();let root;
 globalThis[key]=env;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 async function compile(url){
  if(cache.has(url.href))return cache.get(url.href);
  const task=(async()=>{let source=sourceTransform(await readFile(url,'utf8'),url),changes=[],body=parse(source,{sourceType:'module',plugins:['jsx']}).program.body;
   if(url.pathname.endsWith('/'+name+'.jsx')){
    const exported=componentExport==='default'?body.find(node=>node.type==='ExportDefaultDeclaration')?.declaration:body.find(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.id?.name===componentExport)?.declaration,component=exported?.type==='FunctionDeclaration'?exported:body.find(node=>node.type==='FunctionDeclaration'&&node.id?.name===name),returned=component?.body?.body.find(node=>node.type==='ReturnStatement');
    if(!returned?.argument)throw new Error('Expected actual component root return expression');
    changes.push({start:returned.argument.start,end:returned.argument.end,text:'(globalThis['+JSON.stringify(key)+'].output=('+source.slice(returned.argument.start,returned.argument.end)+'))'});
   }
   for(const item of body.filter(node=>node.type==='ImportDeclaration')){
    const path=item.source.value;
    if(path==='./StudioChrome.jsx'&&name!=='WorkspaceMenuDialog'){changes.push({start:item.start,end:item.end,text:'function StudioToolShelf(props){globalThis['+JSON.stringify(key)+'].shelf=props;return null;}'});continue;}
    if(path==='lucide-react'){changes.push({start:item.start,end:item.end,text:'const '+item.specifiers.map(spec=>spec.local.name+'=()=>null').join(',')+';'});continue;}
    const target=path.startsWith('.')?new URL(path,url):null;
    const href=target?(target.pathname.endsWith('.jsx')||/\/(settings|scientific)-destination-context\.js$/.test(target.pathname)?await compile(target):target.href):pathToFileURL(require.resolve(path)).href;
    changes.push({start:item.source.start,end:item.source.end,text:JSON.stringify(href)});
   }
   for(const item of changes.sort((a,b)=>b.start-a.start))source=source.slice(0,item.start)+item.text+source.slice(item.end);
   if(name==='WorkspaceStatusbar'&&url.pathname.endsWith('/WorkspaceStatusbar.jsx')){
    source=source.replace('{ ActionStatusText }','{ ActionStatusText as ActualActionStatusText }');
    source+='\nfunction ActionStatusText(props){globalThis['+JSON.stringify(key)+'].status=props;return React.createElement(ActualActionStatusText,props);}\n';
   }
   const menubar=url.pathname.endsWith('/WorkspaceMenubar.jsx')&&name==='WorkspaceMenuDialog';
   if(menubar){
    // Preserve real native element types during resolveTree's button test.
    // Convert only its final tree and resolved cloned button output to hosts.
    source=source.replace('return resolveCommand===undefined?tree:resolveTree(tree,resolveCommand,readCommand);','return nativeTree(resolveCommand===undefined?tree:resolveTree(tree,resolveCommand,readCommand));').replace('React.cloneElement(button,','cloneNative(button,').replace('return <>{','return nativeTree(<>{').replace('</small>}</>;','</small>}</>);');
    source+='\nfunction nativeTree(node){if(!React.isValidElement(node))return node;const children=React.Children.map(node.props.children,nativeTree);return typeof node.type==="string"?create(node.type,node.props,children):React.cloneElement(node,{},children);}\nfunction cloneNative(button,props,...children){return nativeTree(React.cloneElement(button,props,...children));}\n';
   }else source=source.replaceAll('React.createElement','create');
   source+='\nconst create=globalThis['+JSON.stringify(key)+'].create;';
   const {code}=await transform(source,{loader:'jsx',format:'esm',jsxFactory:menubar?'React.createElement':'create'});return 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');})();cache.set(url.href,task);return task;
 }
 try{
  const Component=(await import(await compile(new URL('../../src/'+name+'.jsx',import.meta.url))))[componentExport],{SettingsDestinationProvider}=await import(await compile(new URL('../../src/settings-destination-context.js',import.meta.url))),canvas={width:20,height:20};root=createRoot(canvas);
  await root.configure({gl:{domElement:canvas,render(){},setSize(){},setPixelRatio(){}},size:{width:20,height:20,top:0,left:0},frameloop:'never',dpr:1});
  env.components=Object.fromEntries(await Promise.all(components.map(async name=>[name,(await import(await compile(new URL('../../src/'+name+'.jsx',import.meta.url)))).default])));
  env.nativeNodes=()=>host.nodes;
  function BoundComponent(){return wrap(Component,useProps(props,env.components),env);}
  const owner={},render=async changes=>{props={...props,...changes};await act(async()=>root.render(React.createElement(SettingsDestinationProvider,{owner,panel:'scene-controls',open:true,...settingsProviderProps?.(props)},React.createElement(BoundComponent))));return host.snapshot().children;};
  await render({});return await run({all:host.snapshot().children,env,render});
 }finally{if(root)await act(async()=>root.unmount());delete globalThis[key];if(prior===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=prior;}
}
export function chromeText(node){if(node==null||typeof node==='boolean')return '';if(typeof node!=='object')return String(node);return [node.props?.children].flat(Infinity).map(chromeText).join('');}
export async function openExactPrecision(env){
 const disclosure=env.nativeNodes().find(node=>node.tag==='details'&&chromeText(node).includes('Precision selection'));
 if(!disclosure||typeof disclosure.props.onToggle!=='function')throw Error('Actual exact precision disclosure is unavailable.');
 if(!disclosure.props.open)await act(async()=>disclosure.props.onToggle({currentTarget:{open:true}}));
 if(!disclosure.props.open)throw Error('Actual exact precision disclosure did not open.');
}
