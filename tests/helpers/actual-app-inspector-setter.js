import {readFile} from 'node:fs/promises';
import {parse} from '@babel/parser';
const source=await readFile(new URL('../../src/App.jsx',import.meta.url),'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});let expression;
function visit(node){if(!node||typeof node!=='object')return;if(node.type==='VariableDeclarator'&&node.id?.name==='setPropertiesOpen')expression=source.slice(node.init.start,node.init.end);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);}
visit(ast);if(!expression)throw Error('Actual App inspector setter not found.');
const create=Function('ordinarySurfaces','propertiesOpen','setPresentation','retireSettingsDestination','setAutomationOpen','return ('+expression+');');
export function actualAppInspectorSetter({ordinarySurfaces,propertiesOpen,setPresentation,retireSettingsDestination,setAutomationOpen}){return create(ordinarySurfaces,propertiesOpen,setPresentation,retireSettingsDestination,setAutomationOpen);}
